// IndexedDB の読み書き。データはこの端末の中だけに保存し、外には送らない。

const DB_NAME = 'kakeibo';
const DB_VERSION = 1;

export const STORES = {
  records: 'records',
  fixedCosts: 'fixedCosts',
  categories: 'categories',
  meta: 'meta', // 最後に書き出した日など、細かい設定
};

const DEFAULT_CATEGORIES = {
  expense: [
    ['食費', '#e4572e'],
    ['外食費', '#f28c28'],
    ['趣味', '#9b5de5'],
    ['日用品', '#2a9d8f'],
    ['交通費', '#3a86ff'],
    ['医療', '#ef476f'],
    ['衣服', '#c77dff'],
    ['交際費', '#e9a800'],
    ['その他', '#8d99ae'],
  ],
  income: [
    ['給与', '#1d4ed8'],
    ['賞与', '#0891b2'],
    ['副業', '#059669'],
    ['その他', '#64748b'],
  ],
};

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // 将来ストアを増やすときは DB_VERSION を上げて、ここに追加する
      if (!db.objectStoreNames.contains(STORES.records)) {
        const s = db.createObjectStore(STORES.records, { keyPath: 'id' });
        s.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains(STORES.fixedCosts)) {
        db.createObjectStore(STORES.fixedCosts, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.categories)) {
        db.createObjectStore(STORES.categories, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function promisify(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getAll(storeName) {
  const db = await openDB();
  return promisify(db.transaction(storeName).objectStore(storeName).getAll());
}

export async function get(storeName, key) {
  const db = await openDB();
  return promisify(db.transaction(storeName).objectStore(storeName).get(key));
}

export async function put(storeName, value) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  await txDone(tx);
  return value;
}

export async function remove(storeName, key) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await txDone(tx);
}

/** 指定した月（"YYYY-MM"）の記録だけを取り出す */
export async function getRecordsByMonth(month) {
  const db = await openDB();
  const range = IDBKeyRange.bound(`${month}-01`, `${month}-31`);
  return promisify(db.transaction(STORES.records).objectStore(STORES.records).index('date').getAll(range));
}

/** 指定した年（数値）の記録だけを取り出す */
export async function getRecordsByYear(year) {
  const db = await openDB();
  const range = IDBKeyRange.bound(`${year}-01-01`, `${year}-12-31`);
  return promisify(db.transaction(STORES.records).objectStore(STORES.records).index('date').getAll(range));
}

export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/** meta の値を読む（なければ null） */
export async function getMeta(key) {
  const row = await get(STORES.meta, key);
  return row ? row.value : null;
}

export function setMeta(key, value) {
  return put(STORES.meta, { key, value });
}

/** バックアップ用：全データを取り出す */
export async function exportAllData() {
  const [records, fixedCosts, categories] = await Promise.all([
    getAll(STORES.records), getAll(STORES.fixedCosts), getAll(STORES.categories),
  ]);
  return { records, fixedCosts, categories };
}

/** 復元用：記録・固定費・カテゴリを、渡したデータで丸ごと置き換える（途中で失敗したら何も変わらない） */
export async function replaceAllData({ records, fixedCosts, categories }) {
  const db = await openDB();
  const names = [STORES.records, STORES.fixedCosts, STORES.categories];
  const tx = db.transaction(names, 'readwrite');
  const data = { records, fixedCosts, categories };
  for (const name of names) {
    const store = tx.objectStore(name);
    store.clear();
    for (const item of data[name]) store.put(item);
  }
  await txDone(tx);
}

/** 初回起動時に、カテゴリの初期データを登録する */
export async function ensureSeedData() {
  if (!(await getMeta('firstLaunchAt'))) await setMeta('firstLaunchAt', new Date().toISOString());
  const existing = await getAll(STORES.categories);
  if (existing.length > 0) return;
  const db = await openDB();
  const tx = db.transaction(STORES.categories, 'readwrite');
  const store = tx.objectStore(STORES.categories);
  for (const type of ['expense', 'income']) {
    DEFAULT_CATEGORIES[type].forEach(([name, color], i) => {
      store.put({ id: `${type}-${i + 1}`, type, name, color, order: i + 1 });
    });
  }
  await txDone(tx);
}

/** 端末にデータを消されにくくするよう、ブラウザに依頼する（起動のたびに呼ぶ） */
export async function requestPersistentStorage() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch (e) {
    console.warn('persist() に失敗しました', e);
  }
  return false;
}
