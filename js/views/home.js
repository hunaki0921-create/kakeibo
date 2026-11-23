// ホーム画面：月の収支と内訳

import { getAll, getMeta, getRecordsByMonth, STORES } from '../db.js';
import { summarizeMonth, formatYen, FIXED_COST_CATEGORY_ID } from '../calc.js';
import { needsBackupReminder } from '../backup.js';
import { state, categoryById, navigate, render, switchTab, isStandalone } from '../app.js';
import { esc, monthNavHtml, bindMonthNav } from '../ui.js';

export async function renderHome(root, { isStale }) {
  const month = state.month;
  const [records, fixedCosts, lastExportAt, firstLaunchAt] = await Promise.all([
    getRecordsByMonth(month), getAll(STORES.fixedCosts), getMeta('lastExportAt'), getMeta('firstLaunchAt'),
  ]);
  if (isStale()) return;
  const showReminder = needsBackupReminder(lastExportAt, firstLaunchAt);

  const s = summarizeMonth(records, fixedCosts, month);
  const balanceClass = s.balance > 0 ? 'plus' : s.balance < 0 ? 'minus' : '';
  const balanceText = (s.balance > 0 ? '+' : '') + formatYen(s.balance);

  const catRows = s.categoryTotals.map(({ categoryId, amount }) => {
    const isFixed = categoryId === FIXED_COST_CATEGORY_ID;
    const cat = isFixed ? { name: '固定費', color: '#475569' } : categoryById(categoryId) || { name: '（不明）', color: '#cbd5e1' };
    return `
      <li>
        <span class="dot" style="background:${esc(cat.color)}"></span>
        <span class="name">${esc(cat.name)}</span>
        <span class="amount">${formatYen(amount)}</span>
      </li>`;
  }).join('');

  root.innerHTML = `
    <header class="topbar"><h1>家計簿</h1></header>
    ${showInstallGuide() ? `<div class="install-guide" id="install-guide">
      <p><b>ホーム画面に追加して使ってください</b></p>
      <p>Chromeの共有ボタン →「ホーム画面に追加」をしてから、ホーム画面のアイコンで使ってください。タブで開くと記録が別の場所に保存されます。</p>
      <button type="button" class="text-btn" id="close-guide">閉じる</button>
    </div>` : ''}
    ${showReminder ? `<button type="button" class="reminder" id="reminder">
      前回のバックアップから30日以上たちました。バックアップしましょう ›</button>` : ''}
    ${monthNavHtml(month)}

    <section class="card balance">
      <div class="label">月の収支</div>
      <div class="big ${balanceClass}">${balanceText}</div>
    </section>

    <section class="card">
      <dl class="totals">
        <div><dt>収入</dt><dd class="income">${formatYen(s.income)}</dd></div>
        <div><dt>固定費</dt><dd class="expense">${formatYen(s.fixedTotal)}</dd></div>
        <div><dt>変動支出</dt><dd class="expense">${formatYen(s.variableExpense)}</dd></div>
      </dl>
    </section>

    <section class="card">
      <h2>カテゴリ別の支出</h2>
      ${catRows ? `<ul class="cat-totals">${catRows}</ul>` : '<p class="empty">まだ支出の記録がありません</p>'}
    </section>

    <button type="button" class="fab" aria-label="記録を追加">＋</button>
  `;

  bindMonthNav(root, month, (m) => { state.month = m; render(); });
  root.querySelector('.fab').addEventListener('click', () => navigate('input'));
  root.querySelector('#reminder')?.addEventListener('click', () => switchTab('settings'));
  root.querySelector('#close-guide')?.addEventListener('click', () => {
    guideClosed = true; // 閉じても、次にタブで開いたときはまた出す
    root.querySelector('#install-guide').remove();
  });
}

let guideClosed = false;

/** ブラウザのタブで開かれているときだけ「ホーム画面に追加」の案内を出す */
function showInstallGuide() {
  return !guideClosed && !isStandalone();
}
