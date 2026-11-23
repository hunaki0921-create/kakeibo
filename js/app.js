// アプリ全体の起動と、画面の切り替え

import { ensureSeedData, getAll, requestPersistentStorage, STORES } from './db.js';
import { monthOf, todayStr } from './calc.js';
import { renderHome } from './views/home.js';
import { renderInput } from './views/input.js';
import { renderList } from './views/list.js';
import { renderCalendar } from './views/calendar.js';
import { renderReport } from './views/report.js';
import { renderSettings } from './views/settings.js';
import { renderFixed } from './views/fixed.js';

/** 画面をまたいで共有する状態 */
export const state = {
  month: monthOf(todayStr()), // 表示中の月（ホームと明細で共通）
  categories: [],             // カテゴリ一覧（起動時に読み込む）
  listFilter: 'all',          // 明細の絞り込み
  calendarDay: null,          // カレンダーで選んでいる日
  newRecordDate: null,        // 入力画面を開くときの日付（カレンダーから開いたとき）
  reportMode: 'month',        // レポートの表示：'month' か 'year'
  reportSelMonth: null,       // 年のグラフで選んでいる月（"YYYY-MM"）
};

// 画面の一覧。画面を増やすときはここに足す
const routes = {
  home: { render: renderHome, tab: true },
  calendar: { render: renderCalendar, tab: true },
  list: { render: renderList, tab: true },
  report: { render: renderReport, tab: true },
  settings: { render: renderSettings, tab: true },
  input: { render: renderInput, tab: false },
  fixed: { render: renderFixed, tab: false },
};

let navDepth = 0;   // アプリ内で何画面進んだか（戻るボタン用）
let renderSeq = 0;  // 古い描画が後から上書きしないための番号

function currentRoute() {
  const [name, param] = location.hash.replace(/^#\/?/, '').split('/');
  return routes[name] ? { name, param } : { name: 'home', param: undefined };
}

export function categoryById(id) {
  return state.categories.find((c) => c.id === id);
}

export async function reloadCategories() {
  const cats = await getAll(STORES.categories);
  // 支出 → 収入 の順、その中は order 順
  const typeRank = { expense: 0, income: 1 };
  state.categories = cats.sort((a, b) => (typeRank[a.type] - typeRank[b.type]) || (a.order - b.order));
}

/** 画面を描き直す（keepScroll: true ならスクロール位置をそのままにする） */
export function render({ keepScroll = false } = {}) {
  const { name, param } = currentRoute();
  const route = routes[name];
  const seq = ++renderSeq;
  const isStale = () => seq !== renderSeq;

  document.body.classList.toggle('no-tabbar', !route.tab);
  document.querySelectorAll('#tabbar [data-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === name);
  });

  const root = document.getElementById('view');
  if (!keepScroll) window.scrollTo(0, 0);
  return route.render(root, { param, isStale });
}

/** 別の画面へ進む（戻るボタンで戻れる） */
export function navigate(path) {
  history.pushState(null, '', `#/${path}`);
  navDepth++;
  return render();
}

/** 前の画面に戻る */
export function goBack() {
  if (navDepth > 0) {
    history.back(); // popstate で描き直される
  } else {
    history.replaceState(null, '', '#/home');
    render();
  }
}

export function switchTab(name) {
  history.replaceState(null, '', `#/${name}`);
  render();
}

window.addEventListener('popstate', () => {
  navDepth = Math.max(0, navDepth - 1);
  render();
});

document.querySelectorAll('#tabbar [data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

/** ホーム画面のアイコンから開かれているか（ブラウザのタブではないか） */
export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker の登録に失敗しました', e));
}

async function start() {
  registerServiceWorker();
  requestPersistentStorage(); // 結果は待たない
  await ensureSeedData();
  await reloadCategories();
  // 入力画面のURLで開かれたときは、戻り先がないのでホームから始める
  if (!routes[currentRoute().name].tab) history.replaceState(null, '', '#/home');
  render();
}

start().catch((e) => {
  console.error(e);
  document.getElementById('view').innerHTML =
    `<p class="empty">起動に失敗しました。<br>${String(e.message || e)}</p>`;
});
