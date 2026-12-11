// 本の情報の問い合わせ（順番待ち・取り置き付き）
// 楽天の鍵があれば楽天ブックス／楽天Kobo、無ければ国立国会図書館サーチを使う
import { CONFIG } from './config.js';
import { createQueue } from './lib/queue.js';
import { groupWorks, mergeWork, compactTitle } from './lib/series.js';
import { attachEbookDates, bigCover } from './lib/ebook.js';
import { baseTitle } from './lib/volume.js';
import { parseNdlXml } from './lib/ndl.js';
import { demoResponse } from './demo.js';

const RAKUTEN = 'https://openapi.rakuten.co.jp/services/api';
const BOOKS = '/BooksBook/Search/20170404';
const KOBO = '/Kobo/EbookSearch/20170426';
const TOTAL = '/BooksTotal/Search/20170404';
const NDL = 'https://ndlsearch.ndl.go.jp/api/opensearch';
const DAY = 24 * 60 * 60 * 1000;
const queue = createQueue({ intervalMs: 1100 });
// 本棚の更新や取り込みのように続けて何十回も問い合わせる時は、相手に負担をかけないよう間を長くあける
const slowQueue = createQueue({ intervalMs: 3000 });
const memory = new Map();

export const isDemo = new URLSearchParams(location.search).has('demo');
const useRakuten = () => !isDemo && Boolean(CONFIG.applicationId && CONFIG.accessKey);
/** 国会図書館は鍵が要らないので、いつでも本の情報を取りに行ける */
export const hasKeys = () => true;
export const hasEbookDates = () => isDemo || useRakuten();
export const sourceName = () => (isDemo ? 'お試しデータ' : useRakuten() ? '楽天ブックス／楽天Kobo' : '国立国会図書館サーチ');

export function todayISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ---------- 取り置き ---------- */
function cacheGet(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    const c = JSON.parse(localStorage.getItem(key));
    if (c && Date.now() - c.t < DAY) return c.d;
  } catch { /* 取り置きが壊れていたら取り直す */ }
  return null;
}
function cacheSet(key, d, persist) {
  memory.set(key, d);
  if (!persist) return;
  try {
    localStorage.setItem(key, JSON.stringify({ t: Date.now(), d }));
  } catch {
    pruneCache(true);
  }
}
/** 古い取り置きを消す。all=true なら全部消す（保存場所がいっぱいの時） */
export function pruneCache(all = false) {
  if (all) memory.clear();
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('cache:')) continue;
    try {
      if (all || Date.now() - JSON.parse(localStorage.getItem(k)).t > DAY) localStorage.removeItem(k);
    } catch { localStorage.removeItem(k); }
  }
}

async function getText(url, name) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new Error('インターネットにつながりません');
  }
  if (res.status === 429 || res.status === 503) throw new Error(`${name}が混み合っています。しばらく（10分ほど）たってから、もう一度押してください`);
  if (!res.ok && res.status !== 404) throw new Error(`${name}からエラーが返りました（${res.status}）`);
  return res.ok ? res.text() : '';
}

/* ---------- 国立国会図書館サーチ ---------- */
async function ndlItems(title, persist, bulk) {
  const key = `cache:ndl:${title}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const q = bulk ? slowQueue : queue;
  const xml = await q.add(() => getText(`${NDL}?${new URLSearchParams({ title, cnt: '500' })}`, '国会図書館'));
  // 漫画・小説として使える物だけを、小さくして取り置く
  const items = parseNdlXml(xml).filter((i) => i.kind && !i.split)
    .map(({ title: t, kind, salesDate, isbn, itemUrl }) => ({ title: t, kind, salesDate, isbn, itemUrl }));
  cacheSet(key, items, persist);
  return items;
}

/* ---------- 楽天（鍵がある時） ---------- */
async function rakuten(path, params, persist = true) {
  if (isDemo) return new Promise((r) => setTimeout(() => r(demoResponse(path, params)), 150));
  const qs = new URLSearchParams({ format: 'json', formatVersion: '2', ...params });
  const key = `cache:${path}?${qs}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const data = await queue.add(async () => {
    qs.set('applicationId', CONFIG.applicationId);
    qs.set('accessKey', CONFIG.accessKey);
    const text = await getText(`${RAKUTEN}${path}?${qs}`, '楽天');
    return text ? JSON.parse(text) : { Items: [], pageCount: 0 };
  });
  cacheSet(key, data, persist);
  return data;
}
const rItems = (d) => (d?.Items ?? []).map((x) => x.Item ?? x)
  .map((x) => ({ ...x, largeImageUrl: bigCover(x.largeImageUrl) }));

async function rakutenItems(title, pages, koboPages, persist) {
  const paper = [];
  for (let p = 1; p <= pages; p++) {
    const d = await rakuten(BOOKS, { title, hits: '30', page: String(p), sort: '-releaseDate', outOfStockFlag: '1' }, persist);
    paper.push(...rItems(d));
    if (p >= (d.pageCount ?? 1)) break;
  }
  if (!paper.length && !isDemo) {
    // 題名で当たらない時は、言葉全体での検索に切り替える
    const d = await rakuten(TOTAL, { keyword: title, hits: '30', sort: '-releaseDate', outOfStockFlag: '1', booksGenreId: '001' }, persist);
    paper.push(...rItems(d));
  }
  const ebook = [];
  for (let p = 1; p <= koboPages; p++) {
    const d = await rakuten(KOBO, { title, hits: '30', page: String(p), sort: '-releaseDate' }, persist).catch(() => null);
    if (!d) break;
    ebook.push(...rItems(d));
    if (p >= (d.pageCount ?? 1)) break;
  }
  return { paper, ebook };
}

/** 題名で本を集める。deep=true なら全部の巻まで取りに行く */
async function loadItems(title, { deep = false, persist = true, bulk = false } = {}) {
  if (isDemo || useRakuten()) return rakutenItems(title, deep ? 10 : 2, deep ? 3 : 1, persist);
  return { paper: await ndlItems(title, persist, bulk), ebook: [] };
}

function worksFrom({ paper, ebook }) {
  const today = todayISO();
  return groupWorks(paper, today).map((w) => attachEbookDates(w, ebook, today));
}
const sameWork = (w, title, kind) => w.kind === kind && compactTitle(w.title) === compactTitle(title);

/* ---------- 画面から使うもの ---------- */

// よく使われる略し方（題名検索では略称が当たらないため）
const ALIAS = {
  '転スラ': '転生したらスライムだった件', 'リゼロ': 'Re:ゼロから始める異世界生活', 'このすば': 'この素晴らしい世界に祝福を',
  'ダンまち': 'ダンジョンに出会いを求めるのは間違っているだろうか', '俺ガイル': 'やはり俺の青春ラブコメはまちがっている',
  '薬屋': '薬屋のひとりごと', '鬼滅': '鬼滅の刃', '呪術': '呪術廻戦', 'チェンソー': 'チェンソーマン',
};

/** 検索：作品ごとの最新刊と次巻。入れた言葉と同じ題名の作品を先に、巻の多い順に並べる */
export async function searchOverview(input) {
  const keyword = ALIAS[input.trim()] ?? input.trim();
  const k = compactTitle(keyword);
  return worksFrom(await loadItems(keyword))
    .sort((a, b) => (compactTitle(b.title) === k) - (compactTitle(a.title) === k) || b.volumes.length - a.volumes.length);
}

/** 作品ページ：全部の巻 */
export async function fetchWork(title, kind, old = null) {
  const found = worksFrom(await loadItems(title, { deep: true })).find((w) => sameWork(w, title, kind));
  if (!found) return old;
  return mergeWork(old, found, todayISO());
}

/** 本棚の更新：新しい巻を取りに行く（端末には取り置かない） */
export async function refreshWork(work) {
  const found = worksFrom(await loadItems(work.title, { persist: false, bulk: true })).find((w) => sameWork(w, work.title, work.kind));
  return found ? mergeWork(work, found, todayISO()) : work;
}

/** 取り込み：本棚の題名に一番合う作品を探す */
export async function findWorkForTitle(title, maxOwned) {
  const works = worksFrom(await loadItems(title, { persist: false, bulk: true }));
  const t = compactTitle(baseTitle(title));
  const exact = works.filter((w) => compactTitle(w.title) === t);
  const pool = exact.length ? exact : works.filter((w) => compactTitle(w.title).startsWith(t) || t.startsWith(compactTitle(w.title)));
  if (!pool.length) return null;
  // 漫画と小説の両方が当たる時は、持っている巻の番号まで出ている方を選び、同じなら漫画
  pool.sort((a, b) => {
    const fa = Math.max(...a.volumes.map((v) => v.no)) >= maxOwned ? 1 : 0;
    const fb = Math.max(...b.volumes.map((v) => v.no)) >= maxOwned ? 1 : 0;
    return fb - fa || (a.kind === 'manga' ? -1 : 1);
  });
  return pool[0];
}
