// レポート画面：月／年を切り替えて、グラフと集計を表示する
// 月：カテゴリ別の支出を横棒グラフで（固定費は「固定費」として1本）
// 年：1〜12月の収入と支出（固定費＋変動支出の積み上げ）の棒グラフに、収支の折れ線を重ねる

import { getAll, getRecordsByMonth, getRecordsByYear, STORES } from '../db.js';
import {
  summarizeMonth, summarizeYear, categoryBreakdown, niceScale, formatAxis, formatYen, shiftMonth,
  FIXED_COST_CATEGORY_ID,
} from '../calc.js';
import { state, categoryById, render } from '../app.js';
import { esc, monthNavHtml, bindMonthNav } from '../ui.js';

const FIXED_COST_DISPLAY = { name: '固定費', color: '#475569' };
const COLORS = { income: '#1d4ed8', fixed: '#475569', variable: '#dc2626', balance: '#111827' };

export async function renderReport(root, ctx) {
  const mode = state.reportMode;
  const view = mode === 'year' ? await yearView(ctx) : await monthView(ctx);
  if (view == null || ctx.isStale()) return;

  root.innerHTML = `
    <header class="topbar"><h1>レポート</h1></header>
    <div class="segmented" role="tablist">
      <button type="button" data-mode="month" class="${mode === 'month' ? 'active' : ''}">月</button>
      <button type="button" data-mode="year" class="${mode === 'year' ? 'active' : ''}">年</button>
    </div>
    ${view.html}
  `;

  root.querySelectorAll('[data-mode]').forEach((b) => {
    b.addEventListener('click', () => { state.reportMode = b.dataset.mode; render(); });
  });
  view.bind(root);
}

const signed = (n) => `${n > 0 ? '+' : ''}${formatYen(n)}`;
const signClass = (n) => (n > 0 ? 'plus' : n < 0 ? 'minus' : '');

// ---------------- 月 ----------------
async function monthView({ isStale }) {
  const month = state.month;
  const [records, fixedCosts] = await Promise.all([getRecordsByMonth(month), getAll(STORES.fixedCosts)]);
  if (isStale()) return null;

  const s = summarizeMonth(records, fixedCosts, month);
  const expenseTotal = s.fixedTotal + s.variableExpense;

  const bars = categoryBreakdown(s).map((c) => {
    const cat = c.categoryId === FIXED_COST_CATEGORY_ID
      ? FIXED_COST_DISPLAY
      : categoryById(c.categoryId) || { name: '（不明）', color: '#cbd5e1' };
    // 横棒の長さ：いちばん大きいカテゴリを100%として、小さくても見えるよう最低2%
    const width = Math.max(2, c.ratio * 100);
    return `
      <li class="hbar">
        <div class="hbar-label">
          <span class="dot" style="background:${esc(cat.color)}"></span>
          <span class="name">${esc(cat.name)}</span>
          <span class="amount">${formatYen(c.amount)}</span>
          <span class="share">${c.share === 0 ? '1%未満' : `${c.share}%`}</span>
        </div>
        <div class="hbar-track" aria-hidden="true">
          <div class="hbar-fill" style="width:${width.toFixed(1)}%;background:${esc(cat.color)}"></div>
        </div>
      </li>`;
  }).join('');

  const html = `
    ${monthNavHtml(month)}
    <section class="card">
      <dl class="totals">
        <div><dt>収入</dt><dd class="income">${formatYen(s.income)}</dd></div>
        <div><dt>支出（固定費＋変動支出）</dt><dd class="expense">${formatYen(expenseTotal)}</dd></div>
        <div><dt>収支</dt><dd class="${signClass(s.balance)}">${signed(s.balance)}</dd></div>
      </dl>
    </section>
    <section class="card">
      <h2>カテゴリ別の支出</h2>
      ${bars
        ? `<ul class="hbars">${bars}</ul>
           <p class="hint">％は支出全体（${formatYen(expenseTotal)}）に占める割合です。</p>`
        : '<p class="empty">この月の支出はありません</p>'}
    </section>
  `;
  return {
    html,
    bind(root) { bindMonthNav(root, month, (m) => { state.month = m; render(); }); },
  };
}

// ---------------- 年 ----------------
async function yearView({ isStale }) {
  const year = Number(state.month.slice(0, 4));
  const [records, fixedCosts] = await Promise.all([getRecordsByYear(year), getAll(STORES.fixedCosts)]);
  if (isStale()) return null;

  const y = summarizeYear(records, fixedCosts, year);
  const n = y.monthsCounted;

  const yearNav = `
    <div class="month-nav">
      <button type="button" data-year-shift="-1" aria-label="前の年">‹</button>
      <span class="month-label">${year}年</span>
      <button type="button" data-year-shift="1" aria-label="次の年">›</button>
    </div>`;
  const bindYearNav = (root) => {
    root.querySelectorAll('[data-year-shift]').forEach((b) => {
      b.addEventListener('click', () => { state.month = shiftMonth(state.month, 12 * Number(b.dataset.yearShift)); render(); });
    });
  };

  if (n === 0) {
    return {
      html: `${yearNav}<section class="card"><p class="empty">${year}年はまだ始まっていません</p></section>`,
      bind: bindYearNav,
    };
  }

  // グラフで選んでいる月（タップで切り替え）。なければ集計した最後の月
  let sel = y.months.findIndex((m) => m.month === state.reportSelMonth && m.counted);
  if (sel < 0) sel = n - 1;
  const sm = y.months[sel];

  const period = n === 12 ? '1〜12月' : `1〜${n}月（${n}か月）`;
  const rows = y.months.map((m, i) => `
    <tr class="${m.counted ? 'tappable' : 'future'} ${i === sel ? 'selected' : ''}" ${m.counted ? `data-month="${m.month}"` : ''}>
      <th scope="row">${i + 1}月</th>
      ${m.counted
        ? `<td class="income">${m.income.toLocaleString('ja-JP')}</td>
           <td class="expense">${m.expense.toLocaleString('ja-JP')}</td>
           <td class="${signClass(m.balance)}">${m.balance > 0 ? '+' : ''}${m.balance.toLocaleString('ja-JP')}</td>`
        : '<td>—</td><td>—</td><td>—</td>'}
    </tr>`).join('');

  const html = `
    ${yearNav}
    <section class="card">
      <h2>${year}年の合計 <span class="sub">${period}</span></h2>
      <dl class="totals">
        <div><dt>収入</dt><dd class="income">${formatYen(y.total.income)}</dd></div>
        <div><dt>支出（固定費＋変動支出）</dt><dd class="expense">${formatYen(y.total.expense)}</dd></div>
        <div><dt>収支</dt><dd class="${signClass(y.total.balance)}">${signed(y.total.balance)}</dd></div>
      </dl>
      <h2 class="mt">月平均 <span class="sub">合計 ÷ ${n}か月</span></h2>
      <dl class="totals">
        <div><dt>収入</dt><dd class="income">${formatYen(y.average.income)}</dd></div>
        <div><dt>支出</dt><dd class="expense">${formatYen(y.average.expense)}</dd></div>
        <div><dt>収支</dt><dd class="${signClass(y.average.balance)}">${signed(y.average.balance)}</dd></div>
      </dl>
    </section>

    <section class="card">
      <h2>月ごとの収支</h2>
      <div class="legend">
        <span><i class="sw" style="background:${COLORS.income}"></i>収入</span>
        <span><i class="sw" style="background:${COLORS.fixed}"></i>固定費</span>
        <span><i class="sw" style="background:${COLORS.variable}"></i>変動支出</span>
        <span><i class="sw-line"></i>収支</span>
      </div>
      ${yearChartSvg(y, sel)}
      <dl class="chart-detail" aria-live="polite">
        <div class="head">${sel + 1}月</div>
        <div><dt>収入</dt><dd class="income">${formatYen(sm.income)}</dd></div>
        <div><dt>固定費</dt><dd>${formatYen(sm.fixedTotal)}</dd></div>
        <div><dt>変動支出</dt><dd class="expense">${formatYen(sm.variableExpense)}</dd></div>
        <div><dt>収支</dt><dd class="${signClass(sm.balance)}">${signed(sm.balance)}</dd></div>
      </dl>
      <p class="hint">グラフの月をタップすると、その月の数字が出ます。${n < 12 ? '今年は今月までを集計しています。' : ''}</p>
    </section>

    <section class="card">
      <h2>月ごとの集計表 <span class="sub">単位：円</span></h2>
      <table class="year-table">
        <thead><tr><th scope="col">月</th><th scope="col">収入</th><th scope="col">支出</th><th scope="col">収支</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="hint">行をタップすると、その月のレポートを開きます。</p>
    </section>
  `;

  return {
    html,
    bind(root) {
      bindYearNav(root);
      root.querySelectorAll('[data-slot]').forEach((el) => {
        el.addEventListener('click', () => { state.reportSelMonth = y.months[Number(el.dataset.slot)].month; render({ keepScroll: true }); });
      });
      root.querySelectorAll('tr[data-month]').forEach((tr) => {
        tr.addEventListener('click', () => {
          state.month = tr.dataset.month;
          state.reportMode = 'month';
          render();
        });
      });
    },
  };
}

/** 上の角だけ丸い棒（下の端は0の線にそろえる） */
function barPath(x, yTop, w, yBottom, r = 4) {
  const h = yBottom - yTop;
  if (h <= 0.5) return '';
  const rr = Math.min(r, h, w / 2);
  return `M${x},${yBottom}V${yTop + rr}Q${x},${yTop} ${x + rr},${yTop}H${x + w - rr}Q${x + w},${yTop} ${x + w},${yTop + rr}V${yBottom}Z`;
}

/** 年のグラフ（SVG）：収入の棒・支出の積み上げ棒・収支の折れ線。縦軸は1本（円） */
function yearChartSvg(y, sel) {
  const W = 320;
  const H = 220;
  const pad = { l: 34, r: 4, t: 10, b: 22 };
  const counted = y.months.filter((m) => m.counted);
  const sc = niceScale(
    Math.min(...counted.map((m) => m.balance)),
    Math.max(...counted.flatMap((m) => [m.income, m.expense, m.balance])),
  );
  const plotH = H - pad.t - pad.b;
  const yPos = (v) => pad.t + ((sc.max - v) / (sc.max - sc.min)) * plotH;
  const y0 = yPos(0);
  const slot = (W - pad.l - pad.r) / 12;
  const cx = (i) => pad.l + slot * (i + 0.5);
  const bw = Math.min(10, slot * 0.34);

  const parts = [];
  // 選んでいる月の背景
  parts.push(`<rect x="${pad.l + slot * sel}" y="${pad.t}" width="${slot}" height="${plotH}" fill="#eef2f7" rx="4"/>`);
  // 目盛り線と数字
  for (let v = sc.min; v <= sc.max + 1; v += sc.step) {
    const yy = yPos(v).toFixed(1);
    parts.push(`<line x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}" stroke="${v === 0 ? '#9ca3af' : '#e5e7eb'}" stroke-width="1"/>`);
    parts.push(`<text x="${pad.l - 4}" y="${yy}" dy="0.35em" text-anchor="end" class="axis">${formatAxis(v)}</text>`);
  }
  // 棒
  y.months.forEach((m, i) => {
    if (!m.counted) return;
    const c = cx(i);
    parts.push(`<path d="${barPath(c - bw - 1, yPos(m.income), bw, y0)}" fill="${COLORS.income}"/>`);
    // 支出：下が固定費、上が変動支出（あいだに2pxのすき間）
    const fixedTop = yPos(m.fixedTotal);
    const varOnly = m.fixedTotal === 0;
    if (m.fixedTotal > 0) {
      parts.push(`<path d="${m.variableExpense > 0
        ? `M${c + 1},${y0}V${fixedTop}H${c + 1 + bw}V${y0}Z`
        : barPath(c + 1, fixedTop, bw, y0)}" fill="${COLORS.fixed}"/>`);
    }
    if (m.variableExpense > 0) {
      const base = varOnly ? y0 : fixedTop - 2;
      const top = Math.min(yPos(m.expense), base - 1); // 小さくても1pxは見えるように
      parts.push(`<path d="${barPath(c + 1, top, bw, base)}" fill="${COLORS.variable}"/>`);
    }
  });
  // 収支の折れ線
  const pts = y.months.map((m, i) => (m.counted ? [cx(i), yPos(m.balance)] : null)).filter(Boolean);
  parts.push(`<polyline points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${COLORS.balance}" stroke-width="2" stroke-linejoin="round"/>`);
  pts.forEach(([px, py]) => {
    parts.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4" fill="#fff" stroke="${COLORS.balance}" stroke-width="2"/>`);
  });
  // 月の文字と、タップできる範囲（棒より広く）
  y.months.forEach((m, i) => {
    parts.push(`<text x="${cx(i)}" y="${H - 6}" text-anchor="middle" class="axis ${i === sel ? 'sel' : ''}">${i + 1}</text>`);
    if (m.counted) {
      parts.push(`<rect data-slot="${i}" x="${pad.l + slot * i}" y="0" width="${slot}" height="${H}" fill="transparent" style="cursor:pointer"><title>${i + 1}月</title></rect>`);
    }
  });

  return `<svg class="year-chart" viewBox="0 0 ${W} ${H}" role="img"
    aria-label="${y.year}年の月ごとの収入・支出・収支のグラフ（数字は下の集計表にあります）">${parts.join('')}</svg>`;
}
