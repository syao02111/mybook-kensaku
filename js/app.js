// Mybook検索 画面
import { createStore, nextToBuy } from './lib/store.js';
import { parseShelfText } from './lib/importText.js';
import { runImportQueue, enqueueImport } from './lib/importer.js';
import { createWakeKeeper } from './lib/wake.js';
import { runRefreshQueue, rollForward } from './lib/refresher.js';
import { listReleases, inMonth, monthGrid, shiftMonth, daysUntil } from './lib/calendar.js';

const wake = createWakeKeeper(navigator);
import { effectiveDate } from './lib/ebook.js';
import { KIND_LABEL } from './lib/kind.js';
import { searchOverview, fetchWork, refreshWork, findWorkForTitle, hasKeys, hasEbookDates, sourceName, pruneCache, todayISO } from './api.js';
import { fillCovers } from './covers.js';

const store = createStore(localStorage);
const $main = document.getElementById('main');
const $sheet = document.getElementById('sheet');
const PER_PAGE = 10;
const BACKUP_DAYS = 14;

const state = {
  q: '', results: null, loading: false, error: '',
  works: new Map(),       // 検索や作品ページで取った作品（本棚に入っていない物も）
  loadingWork: new Set(),
  job: null,              // 新刊の確認 {done, total, waitingMs}
  importJob: null,        // 本棚の取り込み {done, total, waitingMs}
  importPreview: null,
  cal: { ym: null, day: null }, // 見ている月と、押した日
  stale: false,           // 巻の情報を開いている間に描き直しを待たせている
};

/* ---------- 小さな道具 ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}
function dateText(v) {
  const d = v && effectiveDate(v);
  return d ? `${d.label}（${d.source}）` : '未定';
}
function shortDate(v) {
  const d = v && effectiveDate(v);
  if (!d) return '';
  const [, m, day] = d.iso.split('-').map(Number);
  return d.exact ? `${m}/${day}発売` : `${d.label.replace(/^\d+年/, '')}発売`;
}
const obi = (kind) => `<span class="obi ${kind}">${KIND_LABEL[kind]}</span>`;
const ebookjapanUrl = (work, no) => `https://ebookjapan.yahoo.co.jp/search/?keyword=${enc(`${work.title} ${no ?? ''}`.trim())}`;
const workHref = (key, page) => `#/work/${enc(key)}${page ? `?p=${page}` : ''}`;
function coverHtml(v, alt) {
  const ph = `<span class="ph">${v ? esc(v.no) : ''}</span>`;
  if (v?.cover) return `<div class="cover">${ph}<img src="${esc(v.cover)}" alt="${esc(alt)}" loading="lazy" onerror="this.remove()"></div>`;
  // 表紙の無い本は、あとで Google Books から探して入れる
  const wait = v?.isbn && /^\d{10,13}X?$/i.test(v.isbn) ? ` data-isbn="${esc(v.isbn)}" data-alt="${esc(alt)}"` : '';
  return `<div class="cover"${wait}>${ph}</div>`;
}
const latestVol = (w) => w.volumes.filter((v) => v.released).at(-1) ?? w.volumes.at(-1);

/** 一文：「◯◯（漫画）の現在の巻数は27巻で、次巻28巻は2027年3月9日（電子）です。」 */
function sentence(w) {
  const now = w.latest != null ? `現在の巻数は${w.latest}巻で、` : 'まだ1冊も発売されていません。';
  const next = w.next ? `次巻${w.next.no}巻は${dateText(w.next)}です。` : '次巻の発売日はまだ出ていません。';
  return `${esc(w.title)}（${KIND_LABEL[w.kind]}）の${now}${next}`;
}
const getWork = (key) => store.getWork(key) ?? state.works.get(key) ?? null;
const owned = (key) => store.getWork(key)?.owned ?? [];

/* ---------- 表紙の表示・非表示 ---------- */
const $coverBtn = document.getElementById('cover-toggle');
function applyCovers() {
  const on = store.getSetting('covers', true);
  document.body.classList.toggle('no-covers', !on);
  $coverBtn.setAttribute('aria-pressed', String(on));
  $coverBtn.textContent = on ? '表紙を隠す' : '表紙を出す';
  if (on) fillCovers($main);
}
$coverBtn.addEventListener('click', () => { store.setSetting('covers', !store.getSetting('covers', true)); applyCovers(); });

/* ---------- 画面の切り替え ---------- */
function route() {
  const [path, query] = location.hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  const tab = parts[0] || 'shelf';
  document.querySelectorAll('.tabbar a').forEach((a) => a.toggleAttribute('aria-current', a.dataset.tab === tab || (tab === 'work' && a.dataset.tab === (state.fromTab || 'search'))));
  document.querySelectorAll('.tabbar a[aria-current]').forEach((a) => a.setAttribute('aria-current', 'page'));
  if (tab !== 'work') state.fromTab = tab;
  closeSheet();
  if (tab === 'work') renderWork(decodeURIComponent(parts.slice(1).join('/')), Number(params.get('p')) || 0);
  else if (tab === 'search') renderSearch();
  else if (tab === 'upcoming') renderUpcoming();
  else if (tab === 'settings') renderSettings();
  else renderShelf();
  fillCovers($main);
}
window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });

/* ---------- 本棚 ---------- */
function isIOS() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function standalone() { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; }

function notices() {
  let h = '';
  if (isIOS() && !standalone() && !store.getSetting('hideInstall', false)) {
    h += `<div class="note"><h3>ホーム画面に追加してください</h3>
      ブラウザのまま使うと、しばらく開かない間に記録が消えることがあります。
      <ol><li>画面の下にある共有ボタン（四角から上向きの矢印）を押す</li>
      <li>「ホーム画面に追加」を押す</li><li>右上の「追加」を押す</li></ol>
      <button class="btn ghost small" data-act="hide-install">閉じる</button></div>`;
  }
  const last = store.getSetting('lastExport', 0);
  if (store.listWorks().length && Date.now() - last > BACKUP_DAYS * 864e5) {
    h += `<div class="note"><h3>記録をファイルに保存しましょう</h3>機種変更や故障に備えて、${last ? '前回の保存から2週間たちました' : 'まだ一度も保存していません'}。
      <div class="row-actions"><button class="btn small" data-act="export">記録をファイルに保存</button></div></div>`;
  }
  return h;
}

function hasNew(w) {
  const o = w.owned ?? [];
  return o.length > 0 && w.latest != null && w.latest > Math.max(...o);
}

/** 取り込み中の仮の行（本の情報はまだ）。押すとその作品名で検索する */
function waitRow(w) {
  const nos = w.owned;
  const span = nos.length ? (nos.length > 1 && nos.at(-1) - nos[0] + 1 === nos.length ? `${nos[0]}〜${nos.at(-1)}巻` : `${nos.join('・')}巻`) : '';
  return `<li><div class="work wait">
    <div class="cover"><span class="ph"></span></div>
    <div><span class="obi wait">${w.notFound ? '見つからず' : '確認中'}</span>
      <p class="title">${esc(w.title)}</p>
      <div class="meta"><span>持っている巻：${span}</span></div>
      <p class="muted">${w.notFound ? '本の情報が見つかりませんでした。作品名を変えて検索し、本棚に入れ直してください。' : '本の情報を取りに行っています。しばらくすると、最新巻などが出ます。'}</p>
      ${w.notFound ? `<div class="row-actions"><button class="btn small" data-act="search-title" data-title="${esc(w.title)}">この名前で検索</button>
        <button class="btn ghost small" data-act="drop-wait" data-key="${esc(w.key)}">本棚から外す</button></div>` : ''}
    </div></div></li>`;
}
function shelfRow(w) {
  if (w.kind === 'wait') return waitRow(w);
  const lv = latestVol(w);
  const buy = nextToBuy(w, w.owned);
  const total = w.latest ?? 0;
  return `<li><a class="work ${w.kind}" href="${workHref(w.key)}">
    ${coverHtml(lv, `${w.title} ${lv?.no ?? ''}巻の表紙`)}
    <div>${obi(w.kind)}
      <p class="title">${esc(w.title)}</p>
      <div class="meta"><span>${w.owned.length} / ${total}巻を持っている</span>
        ${buy ? `<span>次に買う：${buy}巻</span>` : '<span>そろっています</span>'}
        ${hasNew(w) ? '<span class="new">新刊あり</span>' : ''}
        ${w.next ? `<span>次巻 ${esc(shortDate(w.next))}</span>` : ''}</div>
    </div></a></li>`;
}

function renderShelf() {
  const filter = store.getSetting('shelfFilter', 'all');
  const t = store.totals();
  const works = store.listWorks()
    .filter((w) => filter === 'all' || w.kind === filter)
    .sort((a, b) => (hasNew(b) - hasNew(a)) || a.title.localeCompare(b.title, 'ja'));
  const fresh = inMonth(listReleases(store.listWorks(), todayISO()), todayISO().slice(0, 7)).length;
  const chip = (v, label) => `<button class="chip" data-filter="${v}" aria-pressed="${filter === v}">${label}</button>`;
  $main.innerHTML = `${notices()}
    <h1>本棚</h1>
    <div class="totals"><div class="k-manga"><b>${t.manga}</b>冊<br><span class="muted">漫画</span></div>
      <div class="k-novel"><b>${t.novel}</b>冊<br><span class="muted">小説</span></div>
      ${t.wait ? `<div class="k-wait"><b>${t.wait}</b>冊<br><span class="muted">確認中</span></div>` : ''}</div>
    ${fresh ? `<a class="month-link" href="#/upcoming"><span>今月の新刊 <b>${fresh}</b>冊</span><span class="muted">見る</span></a>` : ''}
    ${importStatus()}
    <div class="chips">${chip('all', 'すべて')}${chip('manga', '漫画')}${chip('novel', '小説')}</div>
    ${refreshStatus()}
    ${works.length ? `<ul class="works">${works.map(shelfRow).join('')}</ul>`
      : `<div class="empty"><p>まだ本棚に作品がありません。<br>検索して「本棚に入れる」を押すか、設定から ebookjapan の本棚を取り込めます。</p>
         <a class="btn" href="#/search">作品を検索する</a></div>`}`;
}

/** 新刊の確認を待ち行列に入れて、自動で進める（止まっても次に開いた時に続きから） */
function runRefresh() {
  store.setSetting('refreshQueue', store.listWorks().filter((w) => w.kind !== 'wait').map((w) => w.key));
  startRefresh();
}
function startRefresh() {
  const left = store.getSetting('refreshQueue', []).length;
  if (state.job || !left) return;
  state.job = { done: 0, total: left, waitingMs: 0 };
  const redraw = () => { rerender('shelf'); rerender('upcoming'); };
  redraw();
  wake.hold();
  runRefreshQueue({
    store,
    refresh: refreshWork,
    onProgress: ({ left: rest, waitingMs }) => {
      const j = state.job;
      if (!waitingMs) j.done++;
      j.waitingMs = waitingMs ?? 0;
      j.total = j.done + rest;
      redraw();
    },
  }).then((failed) => {
    store.setSetting('lastRefresh', Date.now());
    toast(failed ? `確かめ終わりました（${failed}作品は取れませんでした）` : '新刊の確認が終わりました');
  }).catch((e) => toast(e.message)).finally(() => { state.job = null; releaseWake(); redraw(); });
}
/** 取り込みと新刊の確認の両方が終わったら、画面が消えるのを許す */
function releaseWake() { if (!state.job && !state.importJob) wake.let(); }

function refreshStatus() {
  if (!store.listWorks().some((w) => w.kind !== 'wait')) return '';
  const j = state.job;
  if (!j) {
    const last = store.getSetting('lastRefresh', 0);
    return `<div class="row-actions"><button class="btn ghost small" data-act="refresh">新刊が出ていないか確かめる</button>
      ${last ? `<span class="muted">前回：${new Date(last).toLocaleDateString('ja-JP')}</span>` : ''}</div>`;
  }
  const wait = j.waitingMs ? `<br>国会図書館が混んでいるか、通信が切れています。${Math.round(j.waitingMs / 60000)}分ほど待ってから自動でやり直します。` : '';
  return `<p class="muted" style="margin:0">新刊を確かめています… ${j.done} / ${j.total} 作品${wait}<br>途中でアプリを閉じても、次に開いた時に続きから進みます。</p>
    <div class="progress"><i style="width:${(j.done / Math.max(1, j.total)) * 100}%"></i></div>`;
}
function rerender(tab) {
  const cur = (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]) || 'shelf';
  if (cur !== tab) return;
  // 巻の情報を見ている間は、勝手に閉じないように後回しにする
  if (!$sheet.hidden) { state.stale = true; return; }
  route();
}

/* ---------- 検索 ---------- */
function resultRow(w) {
  const lv = latestVol(w);
  const o = owned(w.key);
  return `<li><a class="work ${w.kind}" href="${workHref(w.key)}">
    ${coverHtml(lv, `${w.title} ${lv?.no ?? ''}巻の表紙`)}
    <div>${obi(w.kind)}
      <p class="title">${esc(w.title)}</p>
      <p class="sentence">${sentence(w)}</p>
      <div class="meta">${store.hasWork(w.key) ? `<span>本棚にあります・${o.length}冊を持っている</span>` : '<span>押すと全部の巻を表示</span>'}</div>
    </div></a></li>`;
}

function renderSearch() {
  const r = state.results;
  $main.innerHTML = `<h1>検索</h1>
    <form class="searchbox" role="search" data-form="search">
      <label class="sr-only" for="q">作品名</label>
      <input id="q" name="q" type="search" enterkeyhint="search" placeholder="作品名（例：転スラ）" value="${esc(state.q)}" autocomplete="off">
      <button class="btn" type="submit">検索</button>
    </form>
    <p class="muted">漫画版と小説版を分けて表示します。</p>
    ${state.loading ? '<p class="muted">探しています…<br>国会図書館の混み具合によって、30秒ほどかかることがあります。2回目からはすぐに出ます。</p>' : ''}
    ${state.error ? `<p class="error">${esc(state.error)}</p>` : ''}
    ${r && !state.loading ? (r.length ? `<ul class="works">${r.map(resultRow).join('')}</ul>`
      : `<div class="empty"><p>「${esc(state.q)}」に合う漫画・小説が見つかりませんでした。<br>作品名を省略せずに入れると見つかりやすくなります。</p></div>`) : ''}`;
  if (!r && !state.loading) document.getElementById('q').focus();
}

async function doSearch(q) {
  state.q = q.trim();
  if (!state.q) return;
  state.loading = true; state.error = ''; renderSearch();
  try {
    state.results = await searchOverview(state.q);
    for (const w of state.results) if (!state.works.has(w.key) || !store.hasWork(w.key)) state.works.set(w.key, w);
  } catch (e) {
    state.error = e.message; state.results = null;
  }
  state.loading = false;
  rerender('search');
}

/* ---------- 作品ページ ---------- */
function renderWork(key, page) {
  const w = getWork(key);
  if (!w) {
    // 読み込み直した時など：作品の目印（漫画:題名）からもう一度取りに行く
    const [kind, ...rest] = key.split(':');
    const title = rest.join(':');
    if (!state.loadingWork.has(key) && state.missing !== key && title && hasKeys()) {
      state.loadingWork.add(key);
      fetchWork(title, kind, null).then((got) => {
        if (got) state.works.set(key, { ...got, fullAt: Date.now() });
        else state.missing = key;
      }).catch((e) => toast(e.message)).finally(() => { state.loadingWork.delete(key); route(); });
    }
    $main.innerHTML = `<a class="back" href="#/search">← 検索へ戻る</a>
      <p>${state.loadingWork.has(key) ? '作品の情報を取りに行っています…' : '作品が見つかりません。もう一度検索してください。'}</p>`;
    return;
  }
  loadFullWork(w);
  const o = owned(key);
  const pages = Math.max(1, Math.ceil(w.volumes.length / PER_PAGE));
  const firstMissing = w.volumes.findIndex((v) => !o.includes(v.no));
  const p = Math.min(pages, page || Math.floor(Math.max(0, firstMissing) / PER_PAGE) + 1);
  const shown = w.volumes.slice((p - 1) * PER_PAGE, p * PER_PAGE);
  const inShelf = store.hasWork(key);
  const buy = nextToBuy(w, o);
  const back = state.fromTab && state.fromTab !== 'work' ? state.fromTab : 'search';
  $main.innerHTML = `<a class="back" href="#/${back}">← ${{ shelf: '本棚', search: '検索結果', upcoming: '発売予定' }[back] ?? '戻る'}</a>
    ${obi(w.kind)}
    <h1>${esc(w.title)}</h1>
    <p>${sentence(w)}</p>
    <div class="headline"><span class="num">${o.length}<small>冊</small></span>
      <span class="of">/ ${w.latest ?? 0}巻を持っている${buy ? `・次に買う ${buy}巻` : ''}</span></div>
    <div class="row-actions">
      ${inShelf ? '<button class="btn ghost small" data-act="remove">本棚から外す</button>'
        : `<button class="btn small ${w.kind}" data-act="add">本棚に入れる</button>`}
      <form class="uptoform" data-form="upto"><label for="upto">1巻から</label>
        <input id="upto" name="n" type="number" inputmode="numeric" min="1" max="${w.volumes.at(-1)?.no ?? 999}" value="${w.latest ?? ''}">
        <span>巻まで</span><button class="btn ghost small" type="submit">持っている</button></form>
    </div>
    ${state.loadingWork.has(key) ? '<p class="muted">全部の巻を取りに行っています…</p>' : ''}
    <ul class="grid">${shown.map((v) => `<li class="vol ${v.released ? '' : 'upcoming'}">
      <button class="open" data-vol="${v.no}" aria-label="${v.no}巻の詳しい情報">${coverHtml(v, `${w.title} ${v.no}巻の表紙`)}</button>
      <button class="own" data-own="${v.no}" aria-pressed="${o.includes(v.no)}" aria-label="${v.no}巻を持っている">${CHECK}</button>
      <div class="label"><b>${v.no}巻</b>${v.released ? '' : `<span class="date">${esc(shortDate(v))}</span>`}</div>
    </li>`).join('')}</ul>
    ${pages > 1 ? `<nav class="pager" aria-label="ページ">${Array.from({ length: pages }, (_, i) => {
      const a = i * PER_PAGE; const from = w.volumes[a]?.no; const to = w.volumes[Math.min(a + PER_PAGE, w.volumes.length) - 1]?.no;
      return `<a href="${workHref(key, i + 1)}" ${i + 1 === p ? 'aria-current="page"' : ''}>${from}–${to}</a>`;
    }).join('')}</nav>` : ''}`;
  $main.dataset.work = key;
}

async function loadFullWork(w) {
  const key = w.key;
  const fresh = Date.now() - (w.fullAt ?? 0) < 864e5;
  if (fresh || state.loadingWork.has(key) || !hasKeys()) return;
  state.loadingWork.add(key);
  try {
    const full = await fetchWork(w.title, w.kind, w);
    if (full) {
      const done = { ...full, fullAt: Date.now() };
      if (store.hasWork(key)) store.saveWork(done);
      state.works.set(key, done);
    }
  } catch (e) {
    toast(e.message);
  }
  state.loadingWork.delete(key);
  if (location.hash.startsWith(`#/work/${enc(key)}`)) route();
}

function ensureInShelf(key) {
  if (store.hasWork(key)) return;
  const w = getWork(key);
  store.saveWork(w);
  toast('本棚に入れました');
}

/* ---------- 巻の詳しい情報 ---------- */
function openSheet(key, no) {
  const w = getWork(key);
  const v = w?.volumes.find((x) => x.no === no);
  if (!v) return;
  const has = owned(key).includes(no);
  $sheet.querySelector('.sheet-panel').innerHTML = `
    <div class="head">${coverHtml(v, `${w.title} ${no}巻の表紙`)}
      <div>${obi(w.kind)}<h2 id="sheet-title">${esc(w.title)} ${no}巻</h2>
        <dl class="dates"><dt>紙</dt><dd>${esc(v.salesDate?.label ?? '未定')}</dd>
          ${hasEbookDates() ? `<dt>電子</dt><dd>${esc(v.ebookDate?.label ?? '未定')}</dd>` : ''}</dl>
        <p class="muted">${v.released ? '発売済み' : 'まだ発売前です'}</p></div></div>
    <div class="row-actions">
      <button class="btn ${has ? 'ghost' : w.kind}" data-sheet-own="${no}">${has ? '持っていないに戻す' : '持っている'}</button>
      <a class="btn ghost" href="${ebookjapanUrl(w, no)}" target="_blank" rel="noopener">ebookjapanで開く</a>
    </div>
    <button class="btn ghost small" data-close style="width:100%">閉じる</button>`;
  $sheet.dataset.key = key;
  $sheet.hidden = false;
  fillCovers($sheet);
  $sheet.querySelector('[data-sheet-own]').focus();
}
function closeSheet() { $sheet.hidden = true; state.stale = false; }
function dismissSheet() {
  const stale = state.stale;
  closeSheet();
  if (stale) route();
}
$sheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) return dismissSheet();
  const b = e.target.closest('[data-sheet-own]');
  if (b) {
    const key = $sheet.dataset.key;
    ensureInShelf(key);
    store.toggleOwned(key, Number(b.dataset.sheetOwn));
    closeSheet();
    route();
  }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$sheet.hidden) dismissSheet(); });

/* ---------- 発売予定 ---------- */
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${y}年${m}月`; };
function moveMonth(n) {
  state.cal = { ym: shiftMonth(state.cal.ym ?? todayISO().slice(0, 7), n), day: null };
  route();
  $main.querySelector(`[data-act="cal-${n < 0 ? 'prev' : 'next'}"]`)?.focus({ preventScroll: true });
}

/** 発売日の1行。押すと、持っている印や ebookjapan を開く窓が出る */
function releaseRow(r, today) {
  const [, m, d] = r.iso.split('-').map(Number);
  const when = r.exact ? `${m}月${d}日（${WD[new Date(`${r.iso}T00:00:00`).getDay()]}）` : `${r.label}（${r.month ? '日にち' : '月'}は未定）`;
  const left = daysUntil(r.iso, today);
  const status = r.owned ? '<span class="have">持っている</span>'
    : r.released ? '<span class="out">発売済み</span>'
    : r.exact && left <= 31 ? `<span>あと${left}日</span>` : '';
  return `<li><button type="button" class="rel ${r.kind}" data-rel="${esc(r.key)}" data-no="${r.no}">
    ${coverHtml(r.vol, `${r.title} ${r.no}巻の表紙`)}
    <span class="rel-body"><span class="rel-when">${when}<small>${r.source}</small></span>
      <span class="t">${esc(r.title)} ${r.no}巻</span>
      <span class="rel-meta">${obi(r.kind)}${status}</span></span></button></li>`;
}
const releaseList = (list, today) => `<ul class="rels">${list.map((r) => releaseRow(r, today)).join('')}</ul>`;

function calendarHtml(all, today) {
  const nowYm = today.slice(0, 7);
  const ym = state.cal.ym ?? nowYm;
  const list = inMonth(all, ym);
  const byDay = Map.groupBy ? Map.groupBy(list.filter((r) => r.exact), (r) => r.iso)
    : list.filter((r) => r.exact).reduce((m, r) => m.set(r.iso, [...(m.get(r.iso) ?? []), r]), new Map());
  const cell = (iso) => {
    if (!iso) return '<td></td>';
    const n = Number(iso.slice(8));
    const books = byDay.get(iso);
    const now = iso === today ? ' today' : '';
    if (!books) return `<td><span class="d${now}">${n}</span></td>`;
    const count = (k) => books.filter((b) => b.kind === k).length;
    const marks = ['manga', 'novel'].filter(count).map((k) => `<i class="${k}">${count(k)}</i>`).join('');
    const label = ['manga', 'novel'].filter(count).map((k) => `${KIND_LABEL[k]}${count(k)}冊`).join('、');
    return `<td><button type="button" class="d has${now}" data-day="${iso}" aria-pressed="${state.cal.day === iso}" aria-label="${n}日 ${label}">${n}<span class="marks">${marks}</span></button></td>`;
  };
  const picked = state.cal.day ? byDay.get(state.cal.day) : null;
  const below = picked ? releaseList(picked, today)
    : ym !== nowYm && list.length ? releaseList(list, today)
    : `<p class="muted cal-hint">${list.some((r) => r.exact) ? '色の付いた日を押すと、その日に出る本が表示されます。' : list.length ? '日にちが決まっている本はありません。' : `${monthLabel(ym)}に発売される本は、いま分かっている中にはありません。`}</p>`;
  return `<section class="cal-box" aria-label="発売日のカレンダー">
    <div class="cal-head"><button type="button" class="cal-nav" data-act="cal-prev" aria-label="前の月"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>
      <h2 aria-live="polite">${monthLabel(ym)}</h2>
      <button type="button" class="cal-nav" data-act="cal-next" aria-label="次の月"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></button></div>
    <table class="month"><thead><tr>${WD.map((w) => `<th scope="col">${w}</th>`).join('')}</tr></thead>
      <tbody>${monthGrid(ym).map((w) => `<tr>${w.map(cell).join('')}</tr>`).join('')}</tbody></table>
    <p class="legend"><span><i class="manga"></i>漫画</span><span><i class="novel"></i>小説</span><span class="muted">数字は冊数</span>
      ${ym !== nowYm ? '<button type="button" class="btn ghost small" data-act="cal-today">今月に戻る</button>' : ''}</p>
    ${below}</section>`;
}

function renderUpcoming() {
  const today = todayISO();
  const nowYm = today.slice(0, 7);
  const works = store.listWorks();
  const all = listReleases(works, today);
  const month = inMonth(all, nowYm);
  const later = all.filter((r) => !r.released && r.month !== nowYm);
  const waiting = works.filter((w) => w.kind === 'wait' && !w.notFound).length;
  if (!works.length) {
    $main.innerHTML = `<h1>発売予定</h1><div class="empty"><p>本棚に作品を入れると、新刊の発売日がここに出ます。</p>
      <a class="btn" href="#/search">作品を検索する</a></div>`;
    return;
  }
  $main.innerHTML = `<h1>発売予定</h1>
    <p class="muted">本棚にある作品の新刊です。${hasEbookDates()
      ? '電子版の発売日を出し、まだ分からない時は紙の本の日付を出します。'
      : '紙の本の発売日です。電子版は同じ日か、少し遅れて出ることがあります。'}</p>
    ${waiting ? `<p class="muted">確認中の${waiting}作品は、本の情報が取れてからここに出ます。</p>` : ''}
    ${refreshStatus()}
    <h2>今月の新刊${month.length ? `<small class="count">${month.length}冊</small>` : ''}</h2>
    ${month.length ? releaseList(month, today) : `<p class="muted">${monthLabel(nowYm)}に発売される本は、いま分かっている中にはありません。</p>`}
    <h2>カレンダー</h2>
    ${calendarHtml(all, today)}
    <h2>来月より先の予定</h2>
    ${later.length ? releaseList(later, today) : '<p class="muted">来月より先の発売日は、まだ出ていません。</p>'}`;
}

/* ---------- 設定 ---------- */
function renderSettings() {
  const job = state.importJob;
  const prev = state.importPreview;
  const last = store.getSetting('lastExport', 0);
  const notFound = store.getSetting('importNotFound', []);
  $main.innerHTML = `<h1>設定</h1>
    <section class="setting"><h2>ebookjapan の本棚を取り込む</h2>
      <p class="muted">持っている巻に、まとめて印を付けます。パスワードは使いません。</p>
      <p class="muted"><b>パソコンがあると楽です。</b></p>
      <ol class="muted"><li>パソコンで ebookjapan のサイトを開き、本棚（または注文履歴）を出す</li>
        <li>キーボードの Ctrl と A を一緒に押して全部選び、Ctrl と C でコピーする</li>
        <li>LINE の自分あてなどに貼って送り、iPhone でその文字をコピーする</li>
        <li>下の欄に貼り付けて「読み取る」を押す</li></ol>
      <p class="muted">iPhone だけでやる時は、Safari で本棚を開き、文字を長押しして選べる所までコピーします。何回かに分けて貼っても、前の分に足されていきます。「1〜17巻」のような書き方も読めます。</p>
      ${job ? importStatus()
        : prev ? `<p>${prev.entries.length}作品を読み取りました${prev.skipped ? `（読み取れなかった行：${prev.skipped}行）` : ''}。入れない物は印を外してください。</p>
          <ul class="checklist">${prev.entries.map((e, i) => `<li><label><input type="checkbox" data-pick="${i}" checked>
            <span>${esc(e.title)}<br><span class="muted">${e.volumes.join('・')}巻</span></span></label></li>`).join('')}</ul>
          <div class="row-actions"><button class="btn" data-act="import-run">本棚に入れる</button><button class="btn ghost" data-act="import-cancel">やめる</button></div>`
        : `<label class="sr-only" for="shelf-text">本棚の文字</label><textarea id="shelf-text" placeholder="ここに貼り付け"></textarea>
          <div class="row-actions"><button class="btn" data-act="import-parse">読み取る</button></div>`}
      ${notFound.length && !job ? `<p class="muted">見つからなかった作品：${notFound.map(esc).join('、')}<br>検索の画面で、作品名を変えて探してください。</p>` : ''}
    </section>
    <section class="setting"><h2>記録の保存</h2>
      <p class="muted">機種変更に備えて、持っている巻の記録をファイルに保存できます。${last ? `前回の保存：${new Date(last).toLocaleDateString('ja-JP')}` : 'まだ一度も保存していません。'}</p>
      <div class="row-actions"><button class="btn" data-act="export">記録をファイルに保存</button>
        <label class="btn ghost">ファイルから戻す<input type="file" accept="application/json,.json" data-act="import-file" hidden></label></div>
    </section>
    <section class="setting"><h2>表紙</h2>
      <div class="row-actions"><button class="btn ghost" data-act="covers">${store.getSetting('covers', true) ? '表紙を隠す' : '表紙を出す'}</button></div>
    </section>
    <section class="setting"><h2>取り置いた本の情報</h2>
      <p class="muted">本の情報は1日取り置いています。最新の情報をすぐに見たい時に消してください。</p>
      <div class="row-actions"><button class="btn ghost" data-act="clear-cache">取り置きを消す</button></div>
    </section>
    <p class="muted" style="margin-top:20px">Mybook検索・本の情報：${sourceName()}${hasEbookDates() ? '' : `のAPIを利用しています。
      国立国会図書館の書誌データは <a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noopener">CC BY 4.0</a>、
      発売前の本の情報は出版情報登録センター（JPRO）によるものです。表紙：Google Books`}</p>`;
}

/** 取り込み待ちの行列に足して、自動で進める（止まっても次に開いた時に続きから） */
function runImport(entries) {
  if (!store.getSetting('importQueue', []).length) store.setSetting('importNotFound', []);
  enqueueImport(store, entries);
  state.importPreview = null;
  toast(`${entries.length}作品を本棚に入れました。本の情報は少しずつ取りに行きます`);
  location.hash = '#/shelf';
  startImport();
}
function startImport() {
  const left = store.getSetting('importQueue', []).length;
  if (state.importJob || !left) return;
  state.importJob = { done: 0, total: left, waitingMs: 0 };
  const redraw = () => { rerender('settings'); rerender('shelf'); };
  redraw();
  wake.hold();
  runImportQueue({
    store,
    find: findWorkForTitle,
    onProgress: ({ left: rest, waitingMs }) => {
      const j = state.importJob;
      if (!waitingMs) j.done++;
      j.waitingMs = waitingMs ?? 0;
      j.total = j.done + rest;
      redraw();
    },
  }).then(() => {
    const miss = store.getSetting('importNotFound', []).length;
    toast(miss ? `取り込みが終わりました（見つからなかった作品：${miss}）` : '取り込みが終わりました');
  }).catch((e) => toast(e.message)).finally(() => { state.importJob = null; releaseWake(); redraw(); });
}
function importStatus() {
  const j = state.importJob;
  if (!j) return '';
  const wait = j.waitingMs ? `<br>国会図書館が混んでいるので、${Math.round(j.waitingMs / 60000)}分ほど待ってから自動でやり直します。` : '';
  return `<div class="setting"><p>本棚を取り込んでいます… ${j.done} / ${j.total} 作品${wait}</p>
    <div class="progress"><i style="width:${(j.done / Math.max(1, j.total)) * 100}%"></i></div>
    <p class="muted">取り込み中は、画面が自動で消えないようにしています。この画面のまま置いておくと、最後まで進みます。<br>ホーム画面に戻ると止まりますが、次に開いた時に続きから自動で進みます。</p></div>`;
}

async function exportFile() {
  const text = store.exportJSON();
  const name = `mybook-${todayISO()}.json`;
  const file = new File([text], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Mybook検索の記録' });
      toast('保存しました');
      return route();
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('保存しました');
  route();
}

/* ---------- 押した時の動き ---------- */
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  if (f.dataset.form === 'search') {
    f.querySelector('input').blur();
    doSearch(f.q.value);
  }
  if (f.dataset.form === 'upto') {
    const n = Number(f.n.value);
    if (!n || n < 1) return toast('巻数を入れてください');
    const key = $main.dataset.work;
    ensureInShelf(key);
    store.ownedUpTo(key, n);
    toast(`1巻から${n}巻まで「持っている」にしました`);
    route();
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.matches('[data-act="import-file"]')) {
    const f = e.target.files[0];
    if (!f) return;
    try {
      store.importJSON(await f.text());
      toast('記録を戻しました');
      applyCovers();
    } catch (err) {
      toast(err.message.includes('Mybook') ? err.message : 'このファイルは読み込めません');
    }
    route();
  }
});

$main.addEventListener('click', (e) => {
  const filter = e.target.closest('[data-filter]');
  if (filter) { store.setSetting('shelfFilter', filter.dataset.filter); return route(); }

  const day = e.target.closest('[data-day]');
  if (day) {
    const d = day.dataset.day;
    state.cal.day = state.cal.day === d ? null : d;
    route();
    $main.querySelector(`[data-day="${d}"]`)?.focus({ preventScroll: true });
    return;
  }
  const rel = e.target.closest('[data-rel]');
  if (rel) return openSheet(rel.dataset.rel, Number(rel.dataset.no));

  const own = e.target.closest('[data-own]');
  if (own) {
    const key = $main.dataset.work;
    ensureInShelf(key);
    store.toggleOwned(key, Number(own.dataset.own));
    own.setAttribute('aria-pressed', String(owned(key).includes(Number(own.dataset.own))));
    const h = $main.querySelector('.headline .num');
    if (h) h.innerHTML = `${owned(key).length}<small>冊</small>`;
    return;
  }
  const vol = e.target.closest('[data-vol]');
  if (vol) return openSheet($main.dataset.work, Number(vol.dataset.vol));

  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  const key = $main.dataset.work;
  switch (act) {
    case 'add': ensureInShelf(key); route(); break;
    case 'remove':
      if (confirm('本棚から外しますか？持っている巻の記録も消えます。')) { store.removeWork(key); toast('本棚から外しました'); route(); }
      break;
    case 'hide-install': store.setSetting('hideInstall', true); route(); break;
    case 'export': exportFile(); break;
    case 'refresh': runRefresh(); break;
    case 'cal-prev': moveMonth(-1); break;
    case 'cal-next': moveMonth(1); break;
    case 'cal-today': state.cal = { ym: null, day: null }; route(); break;
    case 'search-title': location.hash = '#/search'; doSearch(e.target.closest('[data-act]').dataset.title); break;
    case 'drop-wait': store.removeWork(e.target.closest('[data-act]').dataset.key); route(); break;
    case 'covers': store.setSetting('covers', !store.getSetting('covers', true)); applyCovers(); route(); break;
    case 'clear-cache': pruneCache(true); toast('取り置きを消しました'); break;
    case 'import-parse': {
      const r = parseShelfText(document.getElementById('shelf-text').value);
      if (!r.entries.length) { toast('作品名と巻数を読み取れませんでした'); break; }
      state.importPreview = r; route(); break;
    }
    case 'import-cancel': state.importPreview = null; route(); break;
    case 'import-run': {
      const picked = [...$main.querySelectorAll('[data-pick]')].filter((c) => c.checked).map((c) => state.importPreview.entries[+c.dataset.pick]);
      if (!picked.length) { toast('1つ以上選んでください'); break; }
      runImport(picked); break;
    }
    default: break;
  }
});

/* ---------- はじめに ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
pruneCache();
rollForward(store, todayISO());
applyCovers();
route();
startImport();
startRefresh();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  wake.again();
  if (rollForward(store, todayISO())) rerender('shelf');
  rerender('upcoming'); // 日付が変わっていることがある
  startImport();
  startRefresh();
});
