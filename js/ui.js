// 画面づくりで共通して使う小さな道具

import { shiftMonth, formatYen } from './calc.js';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/** 文字列をHTMLに入れても安全な形にする（メモなどに < > が入っていても崩れないように） */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** "2026-11" → "2026年11月" */
export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return `${y}年${m}月`;
}

/** "2026-11-23" → "11月23日（月）" */
export function dateLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const w = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  return `${m}月${d}日（${w}）`;
}

/**
 * ファイルを端末に保存する。
 * スマホでは共有シート（「ファイルに保存」などを選べる）、PCではダウンロード。
 * 保存できた（またはダウンロードを始めた）ら true、キャンセルなら false。
 */
export async function saveFile(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  if (isTouch && navigator.canShare) {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return true;
      } catch (e) {
        if (e.name === 'AbortError') return false;
        // 共有できなければ下のダウンロードに切り替える
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/** "2026-11-23T..." → "2026年11月23日" */
export function dateTimeLabel(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

/**
 * 記録1件の行（明細・カレンダーで共通）。タップすると編集画面へ（data-id を使う）
 * cat はカテゴリ（見つからなければ null）
 */
export function recordRowHtml(r, cat) {
  const c = cat || { name: '（不明）', color: '#cbd5e1' };
  const sign = r.type === 'income' ? '+' : '-';
  return `
    <li><button type="button" class="row" data-id="${esc(r.id)}">
      <span class="dot" style="background:${esc(c.color)}"></span>
      <span class="texts">
        <span class="cat">${esc(c.name)}</span>
        ${r.memo ? `<span class="memo">${esc(r.memo)}</span>` : ''}
      </span>
      <span class="amount ${r.type}">${sign}${formatYen(r.amount)}</span>
    </button></li>`;
}

/** 月の切り替え（‹ 2026年11月 ›）のHTML */
export function monthNavHtml(month) {
  return `
    <div class="month-nav">
      <button type="button" data-month-shift="-1" aria-label="前の月">‹</button>
      <span class="month-label">${monthLabel(month)}</span>
      <button type="button" data-month-shift="1" aria-label="次の月">›</button>
    </div>`;
}

/** 月の切り替えボタンが押されたら onChange(新しい月) を呼ぶ */
export function bindMonthNav(root, month, onChange) {
  root.querySelectorAll('[data-month-shift]').forEach((btn) => {
    btn.addEventListener('click', () => onChange(shiftMonth(month, Number(btn.dataset.monthShift))));
  });
}
