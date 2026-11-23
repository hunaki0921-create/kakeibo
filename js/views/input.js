// 入力画面（新規・編集共通）

import { get, put, remove, newId, STORES } from '../db.js';
import { parseAmount, todayStr } from '../calc.js';
import { state, goBack } from '../app.js';
import { esc } from '../ui.js';

/**
 * param があれば編集、なければ新規。
 * 新規のときは await を挟まずに画面を作り、すぐ金額欄にカーソルを置く
 * （iPhoneでタップ直後に数字キーボードを開くため）。
 */
export function renderInput(root, { param, isStale }) {
  if (!param) {
    build(root, null);
    return;
  }
  return get(STORES.records, param).then((record) => {
    if (isStale()) return;
    if (!record) {
      root.innerHTML = `<p class="empty">記録が見つかりませんでした</p>
        <button type="button" class="secondary" id="back">戻る</button>`;
      root.querySelector('#back').addEventListener('click', goBack);
      return;
    }
    build(root, record);
  });
}

function build(root, record) {
  const isEdit = !!record;
  // カレンダーから開いたときは、選んでいた日付を初期値にする
  const initialDate = record ? record.date : (state.newRecordDate || todayStr());
  state.newRecordDate = null;
  let type = record ? record.type : 'expense';
  let categoryId = record ? record.categoryId : null;

  root.innerHTML = `
    <header class="topbar center">
      <button type="button" class="text-btn" id="cancel">キャンセル</button>
      <h1>${isEdit ? '記録の編集' : '記録する'}</h1>
      <span class="text-btn" aria-hidden="true"></span>
    </header>

    <div class="segmented" role="tablist">
      <button type="button" data-type="expense">支出</button>
      <button type="button" data-type="income">収入</button>
    </div>

    <label class="amount-field">
      <input id="amount" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off"
        placeholder="0" aria-label="金額" value="${record ? record.amount : ''}">
      <span>円</span>
    </label>
    <p class="error" id="amount-error"></p>

    <p class="section-label">カテゴリ</p>
    <div class="cat-grid" id="cats"></div>
    <p class="error" id="cat-error"></p>

    <div class="field">
      <label for="date">日付</label>
      <input id="date" type="date" value="${initialDate}">
    </div>
    <div class="field">
      <label for="memo">メモ</label>
      <input id="memo" type="text" maxlength="100" placeholder="任意（100文字まで）" value="${esc(record?.memo)}">
    </div>
    <p class="error" id="date-error"></p>

    <button type="button" class="primary" id="save">保存</button>
    ${isEdit ? '<button type="button" class="danger" id="delete">この記録を削除</button>' : ''}
  `;

  const $ = (sel) => root.querySelector(sel);
  const amountInput = $('#amount');

  function drawType() {
    root.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('active', b.dataset.type === type));
    const cats = state.categories.filter((c) => c.type === type);
    $('#cats').innerHTML = cats.map((c) => `
      <button type="button" class="cat-btn ${c.id === categoryId ? 'selected' : ''}"
        data-cat="${esc(c.id)}" style="--cat-color:${esc(c.color)}">${esc(c.name)}</button>`).join('');
  }

  root.querySelectorAll('[data-type]').forEach((b) => {
    b.addEventListener('click', () => {
      if (type === b.dataset.type) return;
      type = b.dataset.type;
      categoryId = null; // 支出と収入でカテゴリが違うので選び直し
      drawType();
    });
  });

  $('#cats').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    categoryId = btn.dataset.cat;
    $('#cat-error').textContent = '';
    root.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('selected', b === btn));
  });

  amountInput.addEventListener('input', () => { $('#amount-error').textContent = ''; });

  $('#cancel').addEventListener('click', goBack);

  $('#save').addEventListener('click', async () => {
    const amount = parseAmount(amountInput.value);
    const date = $('#date').value;
    let ok = true;
    $('#amount-error').textContent = amount.ok ? '' : amount.message;
    if (!amount.ok) ok = false;
    $('#cat-error').textContent = categoryId ? '' : 'カテゴリを選んでください';
    if (!categoryId) ok = false;
    $('#date-error').textContent = /^\d{4}-\d{2}-\d{2}$/.test(date) ? '' : '日付を選んでください';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) ok = false;
    if (!ok) return;

    const now = new Date().toISOString();
    await put(STORES.records, {
      id: record ? record.id : newId(),
      type,
      date,
      amount: amount.value,
      categoryId,
      paymentMethod: record ? (record.paymentMethod ?? null) : null, // 第3段階で画面に出す
      memo: $('#memo').value.trim().slice(0, 100),
      createdAt: record ? record.createdAt : now,
      updatedAt: now,
    });
    goBack();
  });

  if (isEdit) {
    $('#delete').addEventListener('click', async () => {
      if (!confirm('この記録を削除しますか？\n削除すると元に戻せません。')) return;
      await remove(STORES.records, record.id);
      goBack();
    });
  }

  drawType();
  if (!isEdit) amountInput.focus();
}
