// Service worker cache-first. Naikkan CACHE setiap kali aset berubah agar pengguna mendapat versi baru.
const CACHE = 'cpns-v31';
const ASSETS = [
  './', 'index.html', 'css/style.css',
  'fonts/CalSans.woff2', 'fonts/DMSans.woff2',
  'js/app.js', 'js/cat.js', 'js/catsound.js', 'js/config.js', 'js/dates.js', 'js/notedb.js', 'js/notes.js', 'js/notesync.js', 'js/noteui.js', 'js/schedule.js', 'js/store.js', 'js/sync.js',
  'data/curriculum.js', 'data/timeline.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cpns-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))),
  );
});
