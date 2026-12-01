/* Service worker: приложение работает без интернета.
 * Оболочка приложения берётся из кэша, каталог — сначала из сети, при её отсутствии из кэша.
 * При изменении файлов приложения увеличьте номер версии ниже.
 */
var VERSION = 'toir-v1';
var SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'data/catalog.json'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // внешние ссылки (Диск) не трогаем

  if (url.pathname.endsWith('/data/catalog.json')) {
    // Каталог: сеть → кэш
    e.respondWith(
      fetch(e.request).then(function (res) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put('data/catalog.json', copy); });
        return res;
      }).catch(function () { return caches.match('data/catalog.json'); })
    );
    return;
  }

  // Остальное: кэш → сеть
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request); })
  );
});
