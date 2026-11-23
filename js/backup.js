// バックアップ（書き出し・読み込み）用の計算。画面やデータベースには触らない。

export const BACKUP_APP = 'kakeibo';
export const BACKUP_VERSION = 1;
export const REMINDER_DAYS = 30;

/** 書き出すJSONの中身 */
export function buildBackup({ records, fixedCosts, categories }, now = new Date()) {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    records,
    fixedCosts,
    categories,
  };
}

const isStr = (v) => typeof v === 'string' && v.length > 0;
const isMonth = (v) => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
const isPosInt = (v) => Number.isSafeInteger(v) && v >= 1;

/**
 * 読み込んだJSON文字列をチェックする。
 * OKなら { ok: true, data: { records, fixedCosts, categories } }、ダメなら { ok: false, message }
 */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return { ok: false, message: 'JSONファイルとして読めませんでした' };
  }
  if (!obj || obj.app !== BACKUP_APP) {
    return { ok: false, message: 'この家計簿アプリのバックアップファイルではありません' };
  }
  if (typeof obj.version !== 'number' || obj.version > BACKUP_VERSION) {
    return { ok: false, message: '新しいバージョンのアプリで作られたファイルのため読み込めません' };
  }
  const { records, fixedCosts, categories } = obj;
  if (!Array.isArray(records) || !Array.isArray(fixedCosts) || !Array.isArray(categories)) {
    return { ok: false, message: 'ファイルの中身が足りません' };
  }
  if (categories.length === 0 || !categories.every((c) => isStr(c.id) && isStr(c.name) && (c.type === 'income' || c.type === 'expense'))) {
    return { ok: false, message: 'カテゴリのデータが壊れています' };
  }
  const badRecord = records.findIndex((r) => !(
    isStr(r.id) && (r.type === 'income' || r.type === 'expense') &&
    typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
    isPosInt(r.amount) && isStr(r.categoryId)
  ));
  if (badRecord >= 0) return { ok: false, message: `記録のデータが壊れています（${badRecord + 1}件目）` };
  const badFixed = fixedCosts.findIndex((f) => !(
    isStr(f.id) && isStr(f.name) && Array.isArray(f.periods) && f.periods.length > 0 &&
    f.periods.every((p) => isPosInt(p.amount) && isMonth(p.startMonth) && (p.endMonth == null || isMonth(p.endMonth)))
  ));
  if (badFixed >= 0) return { ok: false, message: `固定費のデータが壊れています（${badFixed + 1}件目）` };

  return { ok: true, data: { records, fixedCosts, categories }, exportedAt: obj.exportedAt ?? null };
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** records をCSVにする（Excelで文字化けしないよう先頭にBOMを付ける） */
export function recordsToCsv(records, categories) {
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const payName = { cash: '現金', card: 'カード', emoney: '電子マネー' };
  const header = ['日付', '収支', 'カテゴリ', '金額', 'メモ', '支払方法'];
  const rows = [...records]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''))
    .map((r) => [
      r.date,
      r.type === 'income' ? '収入' : '支出',
      catName.get(r.categoryId) ?? '',
      r.amount,
      r.memo ?? '',
      payName[r.paymentMethod] ?? '',
    ]);
  return '﻿' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** 日時（ISO文字列）から何日たったか */
export function daysSince(iso, now = new Date()) {
  return Math.floor((now - new Date(iso)) / 86400000);
}

/**
 * ホームに「バックアップしましょう」を出すか。
 * 一度も書き出していなければ、使い始めた日から数える。
 */
export function needsBackupReminder(lastExportAt, firstLaunchAt, now = new Date()) {
  const base = lastExportAt || firstLaunchAt;
  if (!base) return false;
  return daysSince(base, now) >= REMINDER_DAYS;
}
