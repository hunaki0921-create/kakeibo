// 集計の計算。画面やデータベースには触らない「純粋な計算」だけを置く。
// 集計値は保存せず、表示のたびにここで記録から計算する。

export const FIXED_COST_CATEGORY_ID = '__fixed__';

/** "YYYY-MM-DD" → "YYYY-MM" */
export function monthOf(dateStr) {
  return dateStr.slice(0, 7);
}

/** 端末の現地時刻で今日の "YYYY-MM-DD" */
export function todayStr(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** "YYYY-MM" を delta か月ずらす */
export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

/** 固定費の1期間が対象月に有効か（startMonth ≦ 対象月 ≦ endMonth、endMonth が null なら終わりなし） */
export function isPeriodActive(period, month) {
  return period.startMonth <= month && (period.endMonth == null || month <= period.endMonth);
}

/** 固定費1項目の、対象月の金額（有効な期間がなければ 0） */
export function fixedCostAmountForMonth(fixedCost, month) {
  return fixedCost.periods
    .filter((p) => isPeriodActive(p, month))
    .reduce((sum, p) => sum + p.amount, 0);
}

/**
 * 月の集計
 * 月の収支 ＝ 収入合計 −（固定費合計 ＋ 変動支出合計）
 */
export function summarizeMonth(records, fixedCosts, month) {
  let income = 0;
  let variableExpense = 0;
  const byCategory = new Map();

  for (const r of records) {
    if (monthOf(r.date) !== month) continue;
    if (r.type === 'income') {
      income += r.amount;
    } else if (r.type === 'expense') {
      variableExpense += r.amount;
      byCategory.set(r.categoryId, (byCategory.get(r.categoryId) || 0) + r.amount);
    }
  }

  const fixedTotal = fixedCosts.reduce((sum, fc) => sum + fixedCostAmountForMonth(fc, month), 0);

  const categoryTotals = [...byCategory].map(([categoryId, amount]) => ({ categoryId, amount }));
  if (fixedTotal > 0) {
    categoryTotals.push({ categoryId: FIXED_COST_CATEGORY_ID, amount: fixedTotal });
  }
  categoryTotals.sort((a, b) => b.amount - a.amount);

  return {
    income,
    fixedTotal,
    variableExpense,
    balance: income - (fixedTotal + variableExpense),
    categoryTotals,
  };
}

/**
 * 年の集計に含める月の数。
 * 過去の年は12か月、今年は今月まで（先の月の固定費が入らないように）、来年以降は0。
 */
export function countedMonths(year, today = todayStr()) {
  const cy = Number(today.slice(0, 4));
  const cm = Number(today.slice(5, 7));
  if (year < cy) return 12;
  if (year === cy) return cm;
  return 0;
}

/**
 * 年の集計（1〜12月）。集計に含めない月（今年の先の月など）は counted: false で金額0。
 * 月平均 ＝ 合計 ÷ 集計に含めた月の数（四捨五入）
 */
export function summarizeYear(records, fixedCosts, year, today = todayStr()) {
  const n = countedMonths(year, today);
  const zero = () => ({ income: 0, fixedTotal: 0, variableExpense: 0, expense: 0, balance: 0 });
  const total = zero();
  const months = [];
  for (let m = 1; m <= 12; m++) {
    const month = `${year}-${String(m).padStart(2, '0')}`;
    if (m > n) {
      months.push({ month, counted: false, ...zero() });
      continue;
    }
    const s = summarizeMonth(records, fixedCosts, month);
    const row = {
      month,
      counted: true,
      income: s.income,
      fixedTotal: s.fixedTotal,
      variableExpense: s.variableExpense,
      expense: s.fixedTotal + s.variableExpense,
      balance: s.balance,
    };
    for (const k of Object.keys(total)) total[k] += row[k];
    months.push(row);
  }
  const avg = (v) => (n ? Math.round(v / n) : 0);
  return {
    year,
    monthsCounted: n,
    months,
    total,
    average: { income: avg(total.income), expense: avg(total.expense), balance: avg(total.balance) },
  };
}

/**
 * グラフの目盛り：min〜max が入る、きりのいい間隔（1・2・5 × 10のn乗 円）を選ぶ。
 * 戻り値：{ min, max, step }（min は0以下、max は0以上）
 */
export function niceScale(minValue, maxValue, maxTicks = 4) {
  const lo = Math.min(0, minValue);
  const hi = Math.max(0, maxValue);
  const range = hi - lo || 10000;
  const raw = range / maxTicks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((f) => f * pow).find((s) => s >= raw);
  return { min: Math.floor(lo / step) * step, max: Math.ceil(hi / step) * step || step, step };
}

/** グラフの目盛りの文字：250000 → "25万"、-50000 → "-5万"、5000 → "5,000" */
export function formatAxis(n) {
  if (n === 0) return '0';
  if (Math.abs(n) >= 10000) return `${n / 10000}万`;
  return n.toLocaleString('ja-JP');
}

/**
 * 月のレポート用：カテゴリ別の支出に「支出全体に占める割合（%、整数）」と
 * 「いちばん大きいカテゴリを1としたときの長さ（0〜1、横棒の長さ）」を足す。
 * 支出全体 ＝ 固定費 ＋ 変動支出。並びは summarizeMonth と同じ（金額の大きい順）。
 */
export function categoryBreakdown(summary) {
  const total = summary.fixedTotal + summary.variableExpense;
  const max = summary.categoryTotals[0]?.amount || 0;
  return summary.categoryTotals.map(({ categoryId, amount }) => ({
    categoryId,
    amount,
    share: total ? Math.round((amount / total) * 100) : 0,
    ratio: max ? amount / max : 0,
  }));
}

/**
 * 日ごとの収入・支出の合計（カレンダー用）。固定費は含めない。
 * 戻り値：Map("YYYY-MM-DD" → { income, expense })
 */
export function dailyTotals(records) {
  const map = new Map();
  for (const r of records) {
    const t = map.get(r.date) || { income: 0, expense: 0 };
    if (r.type === 'income') t.income += r.amount;
    else if (r.type === 'expense') t.expense += r.amount;
    map.set(r.date, t);
  }
  return map;
}

/**
 * カレンダーのマス目。日曜始まりで、月の前後は null で埋める（7の倍数になる）。
 * 例："2026-11" → [ "2026-11-01", ..., "2026-11-30", null, ... ]
 */
export function calendarCells(month) {
  const [y, m] = month.split('-').map(Number);
  const firstWeekday = new Date(y, m - 1, 1).getDay();
  const days = new Date(y, m, 0).getDate();
  const cells = Array(firstWeekday).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/**
 * カレンダーのマス用の短い金額表示（スマホの狭いマスに収めるため）
 * 99,999 までは "12,345"、10万以上は "25万" "12.3万"（小数第1位まで、切り捨て）
 */
export function formatCompact(n) {
  if (n >= 100000) return `${(Math.floor(n / 1000) / 10).toLocaleString('ja-JP')}万`;
  return n.toLocaleString('ja-JP');
}

/** 1234 → "1,234円"、-1234 → "-1,234円" */
export function formatYen(n) {
  const sign = n < 0 ? '-' : '';
  return `${sign}${Math.abs(n).toLocaleString('ja-JP')}円`;
}

/**
 * 金額入力のチェック。OKなら { ok: true, value }、ダメなら { ok: false, message }
 */
export function parseAmount(input) {
  const s = String(input ?? '').trim().replace(/,/g, '');
  if (s === '') return { ok: false, message: '金額を入力してください' };
  if (s.startsWith('-') || s.startsWith('−')) return { ok: false, message: 'マイナスの金額は入力できません' };
  if (s.includes('.')) return { ok: false, message: '小数は入力できません（1円単位で入力してください）' };
  if (!/^\d+$/.test(s)) return { ok: false, message: '数字だけを入力してください' };
  const value = Number(s);
  if (value === 0) return { ok: false, message: '1円以上を入力してください' };
  if (!Number.isSafeInteger(value)) return { ok: false, message: '金額が大きすぎます' };
  return { ok: true, value };
}
