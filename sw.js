// アプリ本体を取り置き、電波が弱くても開けるようにする（楽天への問い合わせは取り置かない）
const VERSION = 'mybook-v7';
const FILES = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'js/app.js', 'js/api.js', 'js/config.js', 'js/demo.js', 'js/covers.js',
  'js/lib/cover.js', 'js/lib/ndl.js',
  'js/lib/date.js', 'js/lib/ebook.js', 'js/lib/importText.js', 'js/lib/importer.js', 'js/lib/wake.js', 'js/lib/refresher.js', 'js/lib/calendar.js', 'js/lib/kind.js',
  'js/lib/queue.js', 'js/lib/series.js', 'js/lib/store.js', 'js/lib/volume.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return;
  // 新しい版を先に取りに行き、つながらない時だけ取り置きを使う
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
