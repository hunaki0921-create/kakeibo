// 固定費の追加画面（fixed/new）と、詳細・変更画面（fixed/<id>）

import { get, getAll, put, remove, newId, STORES } from '../db.js';
import { parseAmount, formatYen, monthOf, todayStr } from '../calc.js';
import { createPeriods, changeAmount, setEndMonth, lastMonth } from '../fixedCost.js';
import { goBack, render } from '../app.js';
import { esc, monthLabel } from '../ui.js';

const MONTH_RE = /^\d{4}-\d{2}$/;

export async function renderFixed(root, { param, isStale }) {
  if (param === 'new') return renderNew(root);

  const fc = await get(STORES.fixedCosts, param);
  if (isStale()) return;
  if (!fc) {
    root.innerHTML = `<p class="empty">固定費が見つかりませんでした</p>
      <button type="button" class="secondary" id="back">戻る</button>`;
    root.querySelector('#back').addEventListener('click', goBack);
    return;
  }
  renderDetail(root, fc);
}

function header(title) {
  return `
    <header class="topbar center">
      <button type="button" class="text-btn" id="back">‹ 戻る</button>
      <h1>${esc(title)}</h1>
      <span class="text-btn" aria-hidden="true"></span>
    </header>`;
}

// ---------------- 追加 ----------------
function renderNew(root) {
  root.innerHTML = `
    ${header('固定費を追加')}
    <div class="field">
      <label for="name">名前</label>
      <input id="name" type="text" maxlength="30" placeholder="例：家賃、スマホ代" autocomplete="off">
    </div>
    <div class="field">
      <label for="amount">毎月の金額</label>
      <input id="amount" type="text" inputmode="numeric" pattern="[0-9]*" placeholder="0" autocomplete="off">
      <span class="unit">円</span>
    </div>
    <div class="field">
      <label for="start">開始月</label>
      <input id="start" type="month" value="${monthOf(todayStr())}">
    </div>
    <p class="hint">開始月より前の月の集計には含まれません。</p>
    <label class="check-row">
      <input type="checkbox" id="has-end">
      <span>終了月を決める（期間が決まっているもの）</span>
    </label>
    <div class="field" id="end-field" hidden>
      <label for="end">終了月</label>
      <input id="end" type="month" value="${monthOf(todayStr())}">
    </div>
    <p class="hint" id="end-hint" hidden>終了月までは集計に含まれ、その翌月からは含まれません。あとから変更もできます。</p>
    <p class="error" id="error"></p>
    <button type="button" class="primary" id="save">保存</button>
  `;
  const $ = (s) => root.querySelector(s);
  $('#back').addEventListener('click', goBack);

  $('#has-end').addEventListener('change', () => {
    const on = $('#has-end').checked;
    $('#end-field').hidden = !on;
    $('#end-hint').hidden = !on;
    // 開始月より前になっていたら、開始月に合わせておく
    if (on && $('#end').value < $('#start').value) $('#end').value = $('#start').value;
  });

  $('#save').addEventListener('click', async () => {
    const name = $('#name').value.trim();
    const amount = parseAmount($('#amount').value);
    const start = $('#start').value;
    const hasEnd = $('#has-end').checked;
    const end = hasEnd ? $('#end').value : null;
    let err = !name ? '名前を入力してください'
      : !amount.ok ? amount.message
      : !MONTH_RE.test(start) ? '開始月を選んでください'
      : hasEnd && !MONTH_RE.test(end) ? '終了月を選んでください'
      : '';
    const periods = err ? null : createPeriods(amount.value, start, end);
    if (periods && !periods.ok) err = periods.message;
    $('#error').textContent = err;
    if (err) return;

    const all = await getAll(STORES.fixedCosts);
    const order = all.reduce((m, f) => Math.max(m, f.order), 0) + 1;
    await put(STORES.fixedCosts, {
      id: newId(),
      name,
      periods: periods.periods,
      order,
    });
    goBack();
  });

  $('#name').focus();
}

// ---------------- 詳細・変更 ----------------
let flash = ''; // 変更後に一度だけ出すメッセージ

function renderDetail(root, fc) {
  const thisMonth = monthOf(todayStr());
  const end = lastMonth(fc.periods);
  const periods = [...fc.periods].sort((a, b) => a.startMonth.localeCompare(b.startMonth));

  const history = periods.map((p) => `
    <li>
      <span>${monthLabel(p.startMonth)} 〜 ${p.endMonth ? monthLabel(p.endMonth) : ''}</span>
      <b>${formatYen(p.amount)}</b>
    </li>`).join('');

  root.innerHTML = `
    ${header(fc.name)}
    ${flash ? `<p class="notice">${esc(flash)}</p>` : ''}

    <h3 class="day-head">金額の履歴</h3>
    <ul class="history card">${history}</ul>

    <h3 class="day-head">金額を変更</h3>
    <div class="field">
      <label for="new-amount">新しい金額</label>
      <input id="new-amount" type="text" inputmode="numeric" pattern="[0-9]*" placeholder="0" autocomplete="off">
      <span class="unit">円</span>
    </div>
    <div class="field">
      <label for="from">何月から</label>
      <input id="from" type="month" value="${thisMonth}">
    </div>
    <p class="hint">選んだ月より前の月の集計は変わりません。</p>
    <p class="error" id="amount-error"></p>
    <button type="button" class="secondary" id="change">金額を変更</button>

    <h3 class="day-head">解約したとき</h3>
    <div class="field">
      <label for="end">終了月</label>
      <input id="end" type="month" value="${end ?? thisMonth}">
    </div>
    <p class="hint">${end ? `いまは${monthLabel(end)}で終了する設定です。` : 'いまは終了月なし（毎月続く）です。'}終了月までは集計に含まれます。</p>
    <p class="error" id="end-error"></p>
    <button type="button" class="secondary" id="set-end">終了月を設定</button>
    ${end ? '<button type="button" class="secondary" id="clear-end">終了月を取り消す（ずっと続ける）</button>' : ''}

    <h3 class="day-head">名前</h3>
    <div class="field">
      <label for="name">名前</label>
      <input id="name" type="text" maxlength="30" value="${esc(fc.name)}" autocomplete="off">
    </div>
    <p class="error" id="name-error"></p>
    <button type="button" class="secondary" id="rename">名前を変更</button>

    <button type="button" class="danger" id="delete" style="margin-top:40px">この固定費を削除</button>
    <p class="hint">削除は登録ミスの取り消し用です。過去の月の集計からも消えます。解約したときは「終了月を設定」を使ってください。</p>
  `;
  flash = '';

  const $ = (s) => root.querySelector(s);
  $('#back').addEventListener('click', goBack);

  async function save(periods, message) {
    await put(STORES.fixedCosts, { ...fc, periods });
    flash = message;
    render();
  }

  $('#change').addEventListener('click', async () => {
    const amount = parseAmount($('#new-amount').value);
    const from = $('#from').value;
    if (!amount.ok) { $('#amount-error').textContent = amount.message; return; }
    if (!MONTH_RE.test(from)) { $('#amount-error').textContent = '何月から変えるかを選んでください'; return; }
    const res = changeAmount(fc.periods, amount.value, from);
    if (!res.ok) { $('#amount-error').textContent = res.message; return; }
    await save(res.periods, `${monthLabel(from)}から${formatYen(amount.value)}に変更しました`);
  });

  $('#set-end').addEventListener('click', async () => {
    const endMonth = $('#end').value;
    if (!MONTH_RE.test(endMonth)) { $('#end-error').textContent = '終了月を選んでください'; return; }
    const res = setEndMonth(fc.periods, endMonth);
    if (!res.ok) { $('#end-error').textContent = res.message; return; }
    const lost = fc.periods.some((p) => p.startMonth > endMonth);
    if (lost && !confirm(`${monthLabel(endMonth)}より後に予定していた金額変更は消えます。よろしいですか？`)) return;
    await save(res.periods, `${monthLabel(endMonth)}で終了する設定にしました`);
  });

  $('#clear-end')?.addEventListener('click', async () => {
    await save(setEndMonth(fc.periods, null).periods, '終了月を取り消しました');
  });

  $('#rename').addEventListener('click', async () => {
    const name = $('#name').value.trim();
    if (!name) { $('#name-error').textContent = '名前を入力してください'; return; }
    fc.name = name;
    await save(fc.periods, '名前を変更しました');
  });

  $('#delete').addEventListener('click', async () => {
    if (!confirm(`「${fc.name}」を削除しますか？\n過去の月の集計からも消え、元に戻せません。\n解約した場合は「終了月を設定」を使ってください。`)) return;
    await remove(STORES.fixedCosts, fc.id);
    goBack();
  });
}
