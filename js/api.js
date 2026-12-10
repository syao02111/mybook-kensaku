// 楽天ウェブサービスへの問い合わせ（順番待ち・1日取り置き付き）
import { CONFIG } from './config.js';
import { createQueue } from './lib/queue.js';
import { groupWorks, mergeWork } from './lib/series.js';
import { attachEbookDates, bigCover } from './lib/ebook.js';
import { baseTitle } from './lib/volume.js';
import { demoResponse } from './demo.js';

const BASE = 'https://openapi.rakuten.co.jp/services/api';
const BOOKS = '/BooksBook/Search/20170404';
const KOBO = '/Kobo/EbookSearch/20170426';
const DAY = 24 * 60 * 60 * 1000;
const queue = createQueue({ intervalMs: 1100 });

export const isDemo = new URLSearchParams(location.search).has('demo');
export const hasKeys = () => isDemo || Boolean(CONFIG.applicationId && CONFIG.accessKey);

export function todayISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function cacheGet(key) {
  try {
    const c = JSON.parse(localStorage.getItem(key));
    if (c && Date.now() - c.t < DAY) return c.d;
  } catch { /* 取り置きが壊れていたら取り直す */ }
  return null;
}
function cacheSet(key, d) {
  try {
    localStorage.setItem(key, JSON.stringify({ t: Date.now(), d }));
  } catch {
    pruneCache(true);
  }
}
/** 古い取り置きを消す。all=true なら全部消す（保存場所がいっぱいの時） */
export function pruneCache(all = false) {
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('cache:')) continue;
    try {
      if (all || Date.now() - JSON.parse(localStorage.getItem(k)).t > DAY) localStorage.removeItem(k);
    } catch { localStorage.removeItem(k); }
  }
}

async function call(path, params) {
  if (isDemo) return new Promise((r) => setTimeout(() => r(demoResponse(path, params)), 150));
  const qs = new URLSearchParams({ format: 'json', formatVersion: '2', ...params });
  const key = `cache:${path}?${qs}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  if (!hasKeys()) throw new Error('楽天の鍵が未設定です');
  const data = await queue.add(async () => {
    qs.set('applicationId', CONFIG.applicationId);
    qs.set('accessKey', CONFIG.accessKey);
    let res;
    try {
      res = await fetch(`${BASE}${path}?${qs}`);
    } catch {
      throw new Error('インターネットにつながりません');
    }
    const body = await res.json().catch(() => ({}));
    if (res.status === 404 || body?.error === 'not_found') return { Items: [], pageCount: 0 };
    if (!res.ok) {
      if (res.status === 429) throw new Error('楽天が混み合っています。少し待ってからもう一度押してください');
      throw new Error(`楽天からエラーが返りました（${res.status}）`);
    }
    return body;
  });
  cacheSet(key, data);
  return data;
}

const items = (d) => (d?.Items ?? []).map((x) => x.Item ?? x)
  .map((x) => ({ ...x, largeImageUrl: bigCover(x.largeImageUrl) }));

const books = (title, page = 1, extra = {}) =>
  call(BOOKS, { title, hits: '30', page: String(page), sort: '-releaseDate', outOfStockFlag: '1', ...extra });
const kobo = (title, page = 1) =>
  call(KOBO, { title, hits: '30', page: String(page), sort: '-releaseDate' });

async function koboItems(title, pages) {
  const out = [];
  for (let p = 1; p <= pages; p++) {
    const d = await kobo(title, p).catch(() => null);
    if (!d) break;
    out.push(...items(d));
    if (p >= (d.pageCount ?? 1)) break;
  }
  return out;
}

// よく使われる略し方（題名検索では略称が当たらないため）
const ALIAS = {
  '転スラ': '転生したらスライムだった件', 'リゼロ': 'Re:ゼロから始める異世界生活', 'このすば': 'この素晴らしい世界に祝福を',
  'ダンまち': 'ダンジョンに出会いを求めるのは間違っているだろうか', '俺ガイル': 'やはり俺の青春ラブコメはまちがっている',
  '薬屋': '薬屋のひとりごと', '鬼滅': '鬼滅の刃', '呪術': '呪術廻戦', 'チェンソー': 'チェンソーマン',
};
const TOTAL = '/BooksTotal/Search/20170404';

/** 検索：作品ごとの最新刊と次巻（新しい順に2ページ分） */
export async function searchOverview(input) {
  const today = todayISO();
  const keyword = ALIAS[input.trim()] ?? input.trim();
  const all = [];
  for (let p = 1; p <= 2; p++) {
    const d = await books(keyword, p);
    all.push(...items(d));
    if (p >= (d.pageCount ?? 1)) break;
  }
  if (!all.length && !isDemo) {
    // 題名で当たらない時は、言葉全体での検索に切り替える
    const d = await call(TOTAL, { keyword, hits: '30', sort: '-releaseDate', outOfStockFlag: '1', booksGenreId: '001' });
    all.push(...items(d));
  }
  const eb = await koboItems(keyword, 1);
  return groupWorks(all, today)
    .map((w) => attachEbookDates(w, eb, today))
    .sort((a, b) => b.volumes.length - a.volumes.length);
}

/** 作品ページ：全部の巻（最大10ページ = 300冊） */
export async function fetchWork(title, kind, old = null, onProgress = () => {}) {
  const today = todayISO();
  const all = [];
  let pages = 1;
  for (let p = 1; p <= Math.min(pages, 10); p++) {
    const d = await books(title, p);
    pages = d.pageCount ?? 1;
    all.push(...items(d));
    onProgress(p, Math.min(pages, 10));
  }
  const found = groupWorks(all, today).find((w) => w.kind === kind && w.title === title);
  if (!found) return old;
  const eb = await koboItems(title, 3);
  return mergeWork(old, attachEbookDates(found, eb, today), today);
}

/** 本棚の更新：新しい巻だけを軽く取る（1作品につき2回） */
export async function refreshWork(work) {
  const today = todayISO();
  const d = await books(work.title, 1);
  const found = groupWorks(items(d), today).find((w) => w.kind === work.kind && w.title === work.title);
  const eb = await koboItems(work.title, 1);
  if (!found) return mergeWork(work, attachEbookDates({ ...work, volumes: [] }, eb, today), today);
  return mergeWork(work, attachEbookDates(found, eb, today), today);
}

/** 取り込み：本棚の題名に一番合う作品を探す */
export async function findWorkForTitle(title, maxOwned) {
  const today = todayISO();
  const d = await books(title, 1);
  const works = groupWorks(items(d), today);
  const t = baseTitle(title);
  const exact = works.filter((w) => w.title === t);
  const pool = exact.length ? exact : works.filter((w) => w.title.startsWith(t) || t.startsWith(w.title));
  if (!pool.length) return null;
  // 漫画と小説の両方が当たる時は、持っている巻の番号まで出ている方を選び、同じなら漫画
  pool.sort((a, b) => {
    const fa = Math.max(...a.volumes.map((v) => v.no)) >= maxOwned ? 1 : 0;
    const fb = Math.max(...b.volumes.map((v) => v.no)) >= maxOwned ? 1 : 0;
    return fb - fa || (a.kind === 'manga' ? -1 : 1);
  });
  return pool[0];
}
