// 明細画面：月の記録の一覧（日付の新しい順）、カテゴリで絞り込み

import { getRecordsByMonth } from '../db.js';
import { formatYen } from '../calc.js';
import { state, categoryById, navigate, render } from '../app.js';
import { esc, dateLabel, monthNavHtml, bindMonthNav } from '../ui.js';

export async function renderList(root, { isStale }) {
  const month = state.month;
  const all = await getRecordsByMonth(month);
  if (isStale()) return;

  // 絞り込みのボタン。支出と収入で同じ名前（「その他」）があれば区別をつける
  const nameCount = {};
  state.categories.forEach((c) => { nameCount[c.name] = (nameCount[c.name] || 0) + 1; });
  const chipLabel = (c) => nameCount[c.name] > 1 ? `${c.name}（${c.type === 'income' ? '収入' : '支出'}）` : c.name;

  if (state.listFilter !== 'all' && !categoryById(state.listFilter)) state.listFilter = 'all';
  const filter = state.listFilter;

  const records = all
    .filter((r) => filter === 'all' || r.categoryId === filter)
    .sort((a, b) => (b.date.localeCompare(a.date)) || (b.createdAt || '').localeCompare(a.createdAt || ''));

  // 日付ごとにまとめる
  const groups = [];
  for (const r of records) {
    const last = groups[groups.length - 1];
    if (last && last.date === r.date) last.items.push(r);
    else groups.push({ date: r.date, items: [r] });
  }

  const income = records.filter((r) => r.type === 'income').reduce((s, r) => s + r.amount, 0);
  const expense = records.filter((r) => r.type === 'expense').reduce((s, r) => s + r.amount, 0);

  const chips = [
    `<button type="button" class="chip ${filter === 'all' ? 'selected' : ''}" data-filter="all">すべて</button>`,
    ...state.categories.map((c) => `
      <button type="button" class="chip ${filter === c.id ? 'selected' : ''}" data-filter="${esc(c.id)}">
        <span class="dot" style="background:${esc(c.color)}"></span>${esc(chipLabel(c))}
      </button>`),
  ].join('');

  const body = groups.length === 0
    ? `<p class="empty">${filter === 'all' ? 'この月の記録はありません' : 'このカテゴリの記録はありません'}</p>`
    : groups.map((g) => `
      <h3 class="day-head">${dateLabel(g.date)}</h3>
      <ul class="rows">
        ${g.items.map((r) => {
          const cat = categoryById(r.categoryId) || { name: '（不明）', color: '#cbd5e1' };
          const sign = r.type === 'income' ? '+' : '-';
          return `
            <li><button type="button" class="row" data-id="${esc(r.id)}">
              <span class="dot" style="background:${esc(cat.color)}"></span>
              <span class="texts">
                <span class="cat">${esc(cat.name)}</span>
                ${r.memo ? `<span class="memo">${esc(r.memo)}</span>` : ''}
              </span>
              <span class="amount ${r.type}">${sign}${formatYen(r.amount)}</span>
            </button></li>`;
        }).join('')}
      </ul>`).join('');

  root.innerHTML = `
    <header class="topbar"><h1>明細</h1></header>
    ${monthNavHtml(month)}
    <div class="chips">${chips}</div>
    ${records.length ? `<p class="list-summary"><span>収入 <b class="income">${formatYen(income)}</b></span><span>支出 <b class="expense">${formatYen(expense)}</b></span></p>` : ''}
    ${body}
    <button type="button" class="fab" aria-label="記録を追加">＋</button>
  `;

  bindMonthNav(root, month, (m) => { state.month = m; render(); });

  root.querySelectorAll('[data-filter]').forEach((b) => {
    b.addEventListener('click', () => { state.listFilter = b.dataset.filter; render(); });
  });
  const selectedChip = root.querySelector('.chip.selected');
  if (selectedChip) selectedChip.scrollIntoView({ block: 'nearest', inline: 'nearest' });

  root.querySelectorAll('[data-id]').forEach((b) => {
    b.addEventListener('click', () => navigate(`input/${encodeURIComponent(b.dataset.id)}`));
  });
  root.querySelector('.fab').addEventListener('click', () => navigate('input'));
}
