// 表紙の画像が無い本（国会図書館の情報）に、Google Books の表紙を後から入れる
import { createQueue } from './lib/queue.js';
import { googleThumb } from './lib/cover.js';
import { CONFIG } from './config.js';

const queue = createQueue({ intervalMs: 350 });
const FOUND_DAYS = 30;
const MISSING_DAYS = 7;
let stopped = false; // Google に断られたら、その日はもう取りに行かない
const pending = new Map();

function cached(isbn) {
  try {
    const c = JSON.parse(localStorage.getItem(`cover:${isbn}`));
    if (c && Date.now() - c.t < (c.u ? FOUND_DAYS : MISSING_DAYS) * 864e5) return c.u;
  } catch { /* 取り直す */ }
  return null;
}
function remember(isbn, u) {
  try { localStorage.setItem(`cover:${isbn}`, JSON.stringify({ t: Date.now(), u })); } catch { /* いっぱいなら覚えない */ }
}

export function coverFor(isbn) {
  const hit = cached(isbn);
  if (hit !== null) return Promise.resolve(hit);
  if (stopped) return Promise.resolve('');
  if (!pending.has(isbn)) {
    pending.set(isbn, queue.add(async () => {
      if (stopped) return '';
      try {
        const key = CONFIG.googleBooksKey ? `&key=${encodeURIComponent(CONFIG.googleBooksKey)}` : '';
        const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&fields=items(volumeInfo/imageLinks)${key}`);
        if (res.status === 429 || res.status === 403) { stopped = true; return ''; }
        const u = res.ok ? googleThumb(await res.json()) : '';
        remember(isbn, u);
        return u;
      } catch {
        return '';
      }
    }).finally(() => pending.delete(isbn)));
  }
  return pending.get(isbn);
}

/** 画面の中の「表紙待ち」の場所に、見つかった表紙を入れる（見えている物から順に） */
export function fillCovers(root) {
  if (document.body.classList.contains('no-covers')) return;
  for (const el of root.querySelectorAll('.cover[data-isbn]:not([data-filled])')) {
    el.dataset.filled = '1';
    coverFor(el.dataset.isbn).then((u) => {
      if (!u || !el.isConnected) return;
      const img = new Image();
      img.alt = el.dataset.alt || '';
      img.onload = () => { if (img.naturalWidth > 1) el.append(img); };
      img.src = u;
    });
  }
}
