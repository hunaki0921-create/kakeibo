// カレンダー画面：日ごとの収入・支出の合計。日付をタップすると下にその日の明細が出る。
// 固定費は日々の記録ではないので、カレンダーには出さない。

import { getRecordsByMonth } from '../db.js';
import { dailyTotals, calendarCells, formatCompact, formatYen, monthOf, todayStr } from '../calc.js';
import { state, categoryById, navigate, render } from '../app.js';
import { dateLabel, monthNavHtml, bindMonthNav, recordRowHtml } from '../ui.js';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

export async function renderCalendar(root, { isStale }) {
  const month = state.month;
  const records = await getRecordsByMonth(month);
  if (isStale()) return;

  const today = todayStr();
  // 選んでいる日：表示中の月の日でなければ、今月なら今日、それ以外は選ばない
  if (!state.calendarDay || monthOf(state.calendarDay) !== month) {
    state.calendarDay = monthOf(today) === month ? today : null;
  }
  const selected = state.calendarDay;

  const totals = dailyTotals(records);
  const cells = calendarCells(month).map((date, i) => {
    if (!date) return '<div class="cal-cell empty-cell"></div>';
    const t = totals.get(date);
    const day = Number(date.slice(8));
    const cls = [
      'cal-cell',
      date === selected ? 'selected' : '',
      date === today ? 'today' : '',
      i % 7 === 0 ? 'sun' : i % 7 === 6 ? 'sat' : '',
    ].join(' ');
    return `
      <button type="button" class="${cls}" data-date="${date}" aria-label="${dateLabel(date)}">
        <span class="cal-day">${day}</span>
        ${t && t.income ? `<span class="cal-amt income">+${formatCompact(t.income)}</span>` : ''}
        ${t && t.expense ? `<span class="cal-amt expense">-${formatCompact(t.expense)}</span>` : ''}
      </button>`;
  }).join('');

  let dayHtml = '<p class="empty">日付をタップすると、その日の明細が出ます</p>';
  if (selected) {
    const items = records
      .filter((r) => r.date === selected)
      .sort((a, b) => (a.type === b.type ? 0 : a.type === 'income' ? -1 : 1) || (a.createdAt || '').localeCompare(b.createdAt || ''));
    const t = totals.get(selected) || { income: 0, expense: 0 };
    dayHtml = `
      <div class="day-summary">
        <h3 class="day-head">${dateLabel(selected)}</h3>
        <span>${t.income ? `<b class="income">+${formatYen(t.income)}</b>` : ''}
              ${t.expense ? `<b class="expense">-${formatYen(t.expense)}</b>` : ''}</span>
      </div>
      ${items.length
        ? `<ul class="rows">${items.map((r) => recordRowHtml(r, categoryById(r.categoryId))).join('')}</ul>`
        : '<p class="empty">この日の記録はありません</p>'}`;
  }

  root.innerHTML = `
    <header class="topbar"><h1>カレンダー</h1></header>
    ${monthNavHtml(month)}
    <div class="calendar">
      ${WEEK.map((w, i) => `<div class="cal-week ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('')}
      ${cells}
    </div>
    ${dayHtml}
    <button type="button" class="fab" aria-label="${selected ? `${dateLabel(selected)}の記録を追加` : '記録を追加'}">＋</button>
  `;

  bindMonthNav(root, month, (m) => { state.month = m; render(); });

  root.querySelectorAll('[data-date]').forEach((b) => {
    b.addEventListener('click', () => { state.calendarDay = b.dataset.date; render(); });
  });
  root.querySelectorAll('[data-id]').forEach((b) => {
    b.addEventListener('click', () => navigate(`input/${encodeURIComponent(b.dataset.id)}`));
  });
  root.querySelector('.fab').addEventListener('click', () => {
    state.newRecordDate = selected; // 選んでいる日の日付で入力画面を開く
    navigate('input');
  });
}
