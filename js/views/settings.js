// 設定画面：固定費の一覧とバックアップ

import { getAll, getMeta, setMeta, exportAllData, replaceAllData, STORES } from '../db.js';
import { formatYen, fixedCostAmountForMonth, monthOf, todayStr } from '../calc.js';
import { firstMonth, lastMonth } from '../fixedCost.js';
import { buildBackup, parseBackup, recordsToCsv, daysSince } from '../backup.js';
import { state, navigate, render, reloadCategories } from '../app.js';
import { esc, monthLabel, saveFile, dateTimeLabel } from '../ui.js';

let flash = null; // 操作のあとに一度だけ出すメッセージ { text, error }

export async function renderSettings(root, { isStale }) {
  // 書き出すデータは先に読んでおく（スマホの共有シートは、タップ直後でないと開けないため）
  const [fixedCostsRaw, lastExportAt, allData] = await Promise.all([
    getAll(STORES.fixedCosts), getMeta('lastExportAt'), exportAllData(),
  ]);
  if (isStale()) return;
  const fixedCosts = fixedCostsRaw.sort((a, b) => a.order - b.order);

  const thisMonth = monthOf(todayStr());
  const total = fixedCosts.reduce((s, fc) => s + fixedCostAmountForMonth(fc, thisMonth), 0);

  const rows = fixedCosts.map((fc) => {
    const start = firstMonth(fc.periods);
    const end = lastMonth(fc.periods);
    let status;
    let amount;
    let muted = false;
    if (thisMonth < start) {
      status = `${monthLabel(start)}から`;
      amount = fc.periods.find((p) => p.startMonth === start).amount;
    } else if (end != null && thisMonth > end) {
      status = `${monthLabel(end)}で終了`;
      amount = fixedCostAmountForMonth(fc, end);
      muted = true;
    } else {
      status = end != null ? `${monthLabel(end)}まで` : '';
      amount = fixedCostAmountForMonth(fc, thisMonth);
    }
    return `
      <li><button type="button" class="row ${muted ? 'muted' : ''}" data-id="${esc(fc.id)}">
        <span class="texts">
          <span class="cat">${esc(fc.name)}</span>
          ${status ? `<span class="memo">${status}</span>` : ''}
        </span>
        <span class="amount">${formatYen(amount)}</span>
        <span class="chev" aria-hidden="true">›</span>
      </button></li>`;
  }).join('');

  root.innerHTML = `
    <header class="topbar"><h1>設定</h1></header>
    ${flash ? `<p class="notice ${flash.error ? 'error-notice' : ''}">${esc(flash.text)}</p>` : ''}

    <h3 class="day-head">固定費</h3>
    ${rows
      ? `<ul class="rows">${rows}</ul>
         <p class="list-summary"><span>今月の固定費合計 <b>${formatYen(total)}</b></span></p>`
      : '<p class="empty">まだ固定費が登録されていません<br>家賃やスマホ代など、毎月決まって出ていくお金を登録しましょう</p>'}
    <button type="button" class="secondary" id="add-fixed">＋ 固定費を追加</button>

    <h3 class="day-head" style="margin-top:32px">バックアップ</h3>
    <section class="card">
      <p class="backup-date">最後に書き出した日：<b>${lastExportAt
        ? `${dateTimeLabel(lastExportAt)}（${daysSince(lastExportAt) === 0 ? '今日' : `${daysSince(lastExportAt)}日前`}）`
        : 'まだ書き出していません'}</b></p>
      <p class="hint">記録はこの端末の中にだけ保存されています。月に1回は書き出して、iCloud Driveなど別の場所に保管しましょう。</p>
      <button type="button" class="primary" id="export-json">データを書き出す（JSON）</button>
      <button type="button" class="secondary" id="export-csv">明細をCSVで書き出す（Excel用）</button>
    </section>
    <section class="card">
      <h2>復元</h2>
      <p class="hint">書き出したJSONファイルを読み込んで、データを元に戻します。いまのデータは上書きされます。</p>
      <button type="button" class="secondary" id="import">JSONファイルから復元する</button>
      <input type="file" id="import-file" accept=".json,application/json" hidden>
    </section>
  `;
  flash = null;

  root.querySelectorAll('[data-id]').forEach((b) => {
    b.addEventListener('click', () => navigate(`fixed/${encodeURIComponent(b.dataset.id)}`));
  });
  root.querySelector('#add-fixed').addEventListener('click', () => navigate('fixed/new'));
  bindBackup(root, allData);
}

function showFlash(text, error = false) {
  flash = { text, error };
  render();
}

function bindBackup(root, data) {
  const $ = (s) => root.querySelector(s);
  const today = todayStr();

  $('#export-json').addEventListener('click', async () => {
    const json = JSON.stringify(buildBackup(data), null, 2);
    const saved = await saveFile(`kakeibo-backup-${today}.json`, json, 'application/json');
    if (!saved) return;
    await setMeta('lastExportAt', new Date().toISOString());
    showFlash(`書き出しました（記録${data.records.length}件・固定費${data.fixedCosts.length}件）`);
  });

  $('#export-csv').addEventListener('click', async () => {
    await saveFile(`kakeibo-records-${today}.csv`, recordsToCsv(data.records, data.categories), 'text/csv');
  });

  const fileInput = $('#import-file');
  $('#import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    const res = parseBackup(await file.text());
    if (!res.ok) { showFlash(`読み込めませんでした：${res.message}`, true); return; }
    const { records, fixedCosts } = res.data;
    const when = res.exportedAt ? `${dateTimeLabel(res.exportedAt)}に書き出した` : '';
    const ok = confirm(
      `${when}バックアップ（記録${records.length}件・固定費${fixedCosts.length}件）で復元します。\n` +
      'いまこの端末にあるデータはすべて置き換わり、元に戻せません。よろしいですか？');
    if (!ok) return;
    await replaceAllData(res.data);
    await reloadCategories();
    state.listFilter = 'all';
    showFlash(`復元しました（記録${records.length}件・固定費${fixedCosts.length}件）`);
  });
}
