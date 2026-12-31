// Service Worker：アプリのファイルを端末に保存して、オフラインでも開けるようにする。
// 記録データ（IndexedDB）には触らない。
//
// しくみ：まず保存済みのファイルで素早く表示し、裏で最新のファイルを取りにいって保存し直す。
//         そのため、ファイルを更新して公開すると「次に開いたとき」から新しい版になる。
// ファイルを追加・削除したときは、下の FILES を直して CACHE の番号を1つ上げる。

const CACHE = 'kakeibo-v3';

const FILES = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/app.js',
  './js/db.js',
  './js/calc.js',
  './js/categories.js',
  './js/fixedCost.js',
  './js/backup.js',
  './js/ui.js',
  './js/views/home.js',
  './js/views/input.js',
  './js/views/list.js',
  './js/views/calendar.js',
  './js/views/report.js',
  './js/views/settings.js',
  './js/views/fixed.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // ?v=… などの付いたURLも同じファイルとして扱う
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req)
      .then((res) => {
        if (res.ok) cache.put(req.url.split('?')[0], res.clone());
        return res;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(network); // 裏で最新版を保存しておく
      return cached;
    }
    const res = await network;
    if (res) return res;
    // オフラインで、保存もされていない画面を開こうとしたときはトップを返す
    if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
    return Response.error();
  })());
});
