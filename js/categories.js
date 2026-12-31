// カテゴリの初期データと、足りないカテゴリを補う処理（画面やDBには触らない）

// 並び順は、この配列の順番。
// id は記録と結びついているので、一度決めたら変えない・使い回さない。
// カテゴリを増やすときは、入れたい位置に新しい id で足す（使用中のデータにも次の起動時に追加される）。
export const DEFAULT_CATEGORIES = {
  expense: [
    ['expense-1', '食費', '#e4572e'],
    ['expense-2', '外食費', '#f28c28'],
    ['expense-3', '趣味', '#9b5de5'],
    ['expense-4', '日用品', '#2a9d8f'],
    ['expense-5', '交通費', '#3a86ff'],
    ['expense-6', '医療', '#ef476f'],
    ['expense-7', '衣服', '#c77dff'],
    ['expense-10', '美容', '#f472b6'],
    ['expense-8', '交際費', '#e9a800'],
    ['expense-11', '冠婚葬祭', '#a16207'],
    ['expense-9', 'その他', '#8d99ae'],
  ],
  income: [
    ['income-1', '給与', '#1d4ed8'],
    ['income-2', '賞与', '#0891b2'],
    ['income-3', '副業', '#059669'],
    ['income-4', 'その他', '#64748b'],
  ],
};

/**
 * 初期カテゴリのうち足りないものを、決まった位置に補った一覧を返す。
 * すでにあるカテゴリは order（並び順）以外変えない。足りないものがなければ null。
 */
export function addMissingCategories(existing) {
  const result = [];
  let added = false;
  for (const type of ['expense', 'income']) {
    const list = existing.filter((c) => c.type === type).sort((a, b) => a.order - b.order);
    let missing = false;
    DEFAULT_CATEGORIES[type].forEach(([id, name, color], i, defaults) => {
      if (list.some((c) => c.id === id)) return;
      // 1つ前の初期カテゴリのすぐ後ろに入れる
      const prev = i === 0 ? -1 : list.findIndex((c) => c.id === defaults[i - 1][0]);
      list.splice(prev + 1, 0, { id, type, name, color });
      missing = true;
    });
    result.push(...(missing ? list.map((c, i) => ({ ...c, order: i + 1 })) : list));
    added = added || missing;
  }
  return added ? result : null;
}
