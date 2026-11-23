// calc.js の計算が正しいかを確かめるテスト。
// ブラウザで tests/calc-test.html を開くか、ターミナルで `node tests/calc.test.js` で実行できる。

import {
  summarizeMonth, fixedCostAmountForMonth, shiftMonth, formatYen, parseAmount, monthOf, todayStr,
  FIXED_COST_CATEGORY_ID,
} from '../js/calc.js';
import { changeAmount, setEndMonth, createPeriods } from '../js/fixedCost.js';
import { buildBackup, parseBackup, recordsToCsv, needsBackupReminder } from '../js/backup.js';

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
  }
}
function eq(actual, expected) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`期待値 ${b} / 実際 ${a}`);
}

// ---- テストデータ ----
const rent = {
  id: 'f1', name: '家賃', order: 1,
  periods: [
    { amount: 65000, startMonth: '2026-01', endMonth: '2026-12' },
    { amount: 68000, startMonth: '2027-01', endMonth: null },
  ],
};
const phone = {
  id: 'f2', name: 'スマホ代', order: 2,
  periods: [{ amount: 3000, startMonth: '2026-03', endMonth: '2026-06' }],
};
const records = [
  { id: 'r1', type: 'income', date: '2026-11-25', amount: 250000, categoryId: 'income-1' },
  { id: 'r2', type: 'expense', date: '2026-11-01', amount: 1200, categoryId: 'expense-1' },
  { id: 'r3', type: 'expense', date: '2026-11-30', amount: 800, categoryId: 'expense-1' },
  { id: 'r4', type: 'expense', date: '2026-11-15', amount: 5000, categoryId: 'expense-2' },
  { id: 'r5', type: 'expense', date: '2026-10-31', amount: 9999, categoryId: 'expense-1' }, // 前月
  { id: 'r6', type: 'expense', date: '2026-12-01', amount: 7777, categoryId: 'expense-1' }, // 翌月
];

// ---- 固定費 ----
test('固定費：期間内の金額', () => eq(fixedCostAmountForMonth(rent, '2026-05'), 65000));
test('固定費：変更前の最後の月は旧金額', () => eq(fixedCostAmountForMonth(rent, '2026-12'), 65000));
test('固定費：変更月からは新金額', () => eq(fixedCostAmountForMonth(rent, '2027-01'), 68000));
test('固定費：終了月なしならずっと続く', () => eq(fixedCostAmountForMonth(rent, '2030-08'), 68000));
test('固定費：開始前は0', () => eq(fixedCostAmountForMonth(rent, '2025-12'), 0));
test('固定費：終了月は含む', () => eq(fixedCostAmountForMonth(phone, '2026-06'), 3000));
test('固定費：終了月の翌月は0', () => eq(fixedCostAmountForMonth(phone, '2026-07'), 0));

// ---- 月の集計 ----
test('月の集計：2026-11', () => {
  const s = summarizeMonth(records, [rent, phone], '2026-11');
  eq(s.income, 250000);
  eq(s.variableExpense, 7000);
  eq(s.fixedTotal, 65000);
  eq(s.balance, 250000 - (65000 + 7000));
});
test('月の集計：カテゴリ別は金額の大きい順、固定費は1行', () => {
  const s = summarizeMonth(records, [rent, phone], '2026-11');
  eq(s.categoryTotals, [
    { categoryId: FIXED_COST_CATEGORY_ID, amount: 65000 },
    { categoryId: 'expense-2', amount: 5000 },
    { categoryId: 'expense-1', amount: 2000 },
  ]);
});
test('月の集計：固定費が両方有効な月', () => {
  const s = summarizeMonth([], [rent, phone], '2026-04');
  eq(s.fixedTotal, 68000);
  eq(s.balance, -68000);
});
test('月の集計：記録なし・固定費なしは全部0', () => {
  const s = summarizeMonth([], [], '2026-11');
  eq([s.income, s.fixedTotal, s.variableExpense, s.balance, s.categoryTotals.length], [0, 0, 0, 0, 0]);
});

// ---- 月の移動 ----
test('月の移動：翌月', () => eq(shiftMonth('2026-11', 1), '2026-12'));
test('月の移動：年をまたぐ（翌月）', () => eq(shiftMonth('2026-12', 1), '2027-01'));
test('月の移動：年をまたぐ（前月）', () => eq(shiftMonth('2026-01', -1), '2025-12'));
test('monthOf', () => eq(monthOf('2026-11-23'), '2026-11'));
test('todayStr は現地時刻', () => eq(todayStr(new Date(2026, 0, 5, 23, 59)), '2026-01-05'));

// ---- 表示 ----
test('金額表示：3桁区切り', () => eq(formatYen(1234567), '1,234,567円'));
test('金額表示：マイナス', () => eq(formatYen(-1234), '-1,234円'));
test('金額表示：0', () => eq(formatYen(0), '0円'));

// ---- 入力チェック ----
test('入力チェック：正しい金額', () => eq(parseAmount('1500'), { ok: true, value: 1500 }));
test('入力チェック：空はNG', () => eq(parseAmount('').ok, false));
test('入力チェック：0はNG', () => eq(parseAmount('0').ok, false));
test('入力チェック：小数はNG', () => eq(parseAmount('12.5').ok, false));
test('入力チェック：マイナスはNG', () => eq(parseAmount('-300').ok, false));
test('入力チェック：文字はNG', () => eq(parseAmount('abc').ok, false));

// ---- 固定費の金額変更・終了月（js/fixedCost.js） ----
const base = [{ amount: 65000, startMonth: '2026-01', endMonth: null }];

test('金額変更：変更月の前月までは旧金額、変更月から新金額', () => {
  eq(changeAmount(base, 68000, '2027-01').periods, [
    { amount: 65000, startMonth: '2026-01', endMonth: '2026-12' },
    { amount: 68000, startMonth: '2027-01', endMonth: null },
  ]);
});
test('金額変更：過去の月の集計は変わらない', () => {
  const after = { periods: changeAmount(base, 68000, '2027-01').periods };
  eq(fixedCostAmountForMonth(after, '2026-12'), 65000);
  eq(fixedCostAmountForMonth(after, '2027-01'), 68000);
});
test('金額変更：開始月と同じ月から変えると置き換え', () => {
  eq(changeAmount(base, 60000, '2026-01').periods, [{ amount: 60000, startMonth: '2026-01', endMonth: null }]);
});
test('金額変更：終了月は引き継ぐ', () => {
  const ended = [{ amount: 3000, startMonth: '2026-03', endMonth: '2026-10' }];
  eq(changeAmount(ended, 2500, '2026-06').periods, [
    { amount: 3000, startMonth: '2026-03', endMonth: '2026-05' },
    { amount: 2500, startMonth: '2026-06', endMonth: '2026-10' },
  ]);
});
test('金額変更：それより後の予定は置き換わる', () => {
  const two = changeAmount(base, 68000, '2027-01').periods;
  eq(changeAmount(two, 70000, '2026-07').periods, [
    { amount: 65000, startMonth: '2026-01', endMonth: '2026-06' },
    { amount: 70000, startMonth: '2026-07', endMonth: null },
  ]);
});
test('金額変更：同じ金額に戻すと1つにまとまる', () => {
  const two = changeAmount(base, 68000, '2027-01').periods;
  eq(changeAmount(two, 65000, '2027-01').periods, base);
});
test('金額変更：開始月より前はNG', () => eq(changeAmount(base, 1, '2025-12').ok, false));
test('金額変更：終了月より後はNG', () => {
  eq(changeAmount([{ amount: 1, startMonth: '2026-01', endMonth: '2026-03' }], 2, '2026-04').ok, false);
});
test('終了月：設定すると翌月から0', () => {
  const p = { periods: setEndMonth(base, '2026-08').periods };
  eq(fixedCostAmountForMonth(p, '2026-08'), 65000);
  eq(fixedCostAmountForMonth(p, '2026-09'), 0);
});
test('終了月：それより後に始まる期間は消える', () => {
  const two = changeAmount(base, 68000, '2027-01').periods;
  eq(setEndMonth(two, '2026-09').periods, [{ amount: 65000, startMonth: '2026-01', endMonth: '2026-09' }]);
});
test('終了月：取り消すとずっと続く', () => {
  const ended = setEndMonth(base, '2026-08').periods;
  eq(setEndMonth(ended, null).periods, base);
});
test('終了月：開始月より前はNG', () => eq(setEndMonth(base, '2025-12').ok, false));
test('新規登録：終了月が開始月より前はNG', () => eq(createPeriods(1000, '2026-05', '2026-04').ok, false));

// ---- バックアップ（js/backup.js） ----
const cats = [{ id: 'expense-1', type: 'expense', name: '食費', color: '#000', order: 1 }];
const sample = {
  records: [{ id: 'r1', type: 'expense', date: '2026-11-01', amount: 1200, categoryId: 'expense-1', memo: 'カンマ,と"引用符"', paymentMethod: null }],
  fixedCosts: [rent],
  categories: cats,
};

test('バックアップ：書き出し→読み込みで同じ中身に戻る', () => {
  const text = JSON.stringify(buildBackup(sample));
  const res = parseBackup(text);
  eq(res.ok, true);
  eq(res.data, sample);
});
test('バックアップ：JSONでないファイルはNG', () => eq(parseBackup('こんにちは').ok, false));
test('バックアップ：別アプリのJSONはNG', () => eq(parseBackup('{"app":"other"}').ok, false));
test('バックアップ：金額が壊れた記録はNG', () => {
  const bad = buildBackup({ ...sample, records: [{ ...sample.records[0], amount: 1.5 }] });
  eq(parseBackup(JSON.stringify(bad)).ok, false);
});
test('CSV：BOM付き、カンマや引用符を含むメモも崩れない', () => {
  const csv = recordsToCsv(sample.records, cats);
  eq(csv.charCodeAt(0), 0xfeff);
  eq(csv.slice(1).split('\r\n')[1], '2026-11-01,支出,食費,1200,"カンマ,と""引用符""",');
});
test('リマインダー：29日なら出ない、30日なら出る', () => {
  const now = new Date('2026-11-30T12:00:00Z');
  eq(needsBackupReminder('2026-11-01T12:00:01Z', null, now), false);
  eq(needsBackupReminder('2026-10-31T12:00:00Z', null, now), true);
});
test('リマインダー：未書き出しなら使い始めた日から数える', () => {
  const now = new Date('2026-11-30T12:00:00Z');
  eq(needsBackupReminder(null, '2026-11-20T00:00:00Z', now), false);
  eq(needsBackupReminder(null, '2026-10-01T00:00:00Z', now), true);
});

export default results;

// node で直接実行したときは結果を表示する
if (typeof window === 'undefined') {
  const failed = results.filter((r) => !r.ok);
  for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : ' … ' + r.error}`);
  console.log(`\n${results.length - failed.length} / ${results.length} 件成功`);
  if (failed.length) process.exitCode = 1;
}
