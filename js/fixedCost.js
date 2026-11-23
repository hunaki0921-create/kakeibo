// 固定費の「期間ごとの金額」を操作する計算。画面やデータベースには触らない。
// periods は [{ amount, startMonth: "YYYY-MM", endMonth: "YYYY-MM" | null }] で、
// 古い順に並び、重ならない前提。
// どの関数も元の配列は変えずに { ok: true, periods } か { ok: false, message } を返す。

import { shiftMonth } from './calc.js';

const ym = (m) => `${Number(m.slice(0, 4))}年${Number(m.slice(5, 7))}月`;

function sorted(periods) {
  return [...periods].map((p) => ({ ...p })).sort((a, b) => a.startMonth.localeCompare(b.startMonth));
}

/** 隣り合っていて金額が同じ期間を1つにまとめる */
function merge(periods) {
  const out = [];
  for (const p of periods) {
    const last = out[out.length - 1];
    if (last && last.amount === p.amount && last.endMonth != null && shiftMonth(last.endMonth, 1) === p.startMonth) {
      last.endMonth = p.endMonth;
    } else {
      out.push(p);
    }
  }
  return out;
}

export function firstMonth(periods) {
  return sorted(periods)[0]?.startMonth ?? null;
}

/** 最後の月（終わりがなければ null） */
export function lastMonth(periods) {
  const s = sorted(periods);
  return s.length ? s[s.length - 1].endMonth : null;
}

/** 新しく登録するときの periods */
export function createPeriods(amount, startMonth, endMonth = null) {
  if (endMonth != null && endMonth < startMonth) {
    return { ok: false, message: '終了月は開始月より後にしてください' };
  }
  return { ok: true, periods: [{ amount, startMonth, endMonth }] };
}

/**
 * fromMonth 以降の金額を amount に変える。fromMonth より前の月は変わらない。
 * （fromMonth 以降に予定されていた別の金額変更は、今回の金額で置き換わる）
 */
export function changeAmount(periods, amount, fromMonth) {
  const s = sorted(periods);
  const start = s[0].startMonth;
  const end = s[s.length - 1].endMonth;
  if (fromMonth < start) {
    return { ok: false, message: `開始月（${ym(start)}）より前の月は選べません` };
  }
  if (end != null && fromMonth > end) {
    return { ok: false, message: `終了月（${ym(end)}）より後の月は選べません。先に終了月を変更してください` };
  }
  const before = [];
  for (const p of s) {
    if (p.startMonth >= fromMonth) continue; // fromMonth 以降に始まる期間は置き換える
    if (p.endMonth == null || p.endMonth >= fromMonth) p.endMonth = shiftMonth(fromMonth, -1);
    before.push(p);
  }
  return { ok: true, periods: merge([...before, { amount, startMonth: fromMonth, endMonth: end }]) };
}

/** 終了月を設定する（endMonth が null なら終了を取り消して、最後の金額でずっと続ける） */
export function setEndMonth(periods, endMonth) {
  const s = sorted(periods);
  if (endMonth == null) {
    s[s.length - 1].endMonth = null;
    return { ok: true, periods: s };
  }
  if (endMonth < s[0].startMonth) {
    return { ok: false, message: `終了月は開始月（${ym(s[0].startMonth)}）以降にしてください` };
  }
  const kept = s.filter((p) => p.startMonth <= endMonth);
  const last = kept[kept.length - 1];
  last.endMonth = endMonth;
  return { ok: true, periods: kept };
}
