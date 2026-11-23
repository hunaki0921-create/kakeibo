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
