/* Service worker: приложение работает без интернета.
 * Оболочка приложения берётся из кэша, каталог — сначала из сети, при её отсутствии из кэша.
 * Модуль чтения PDF (pdf.js с cdnjs) кэшируется при первом открытии и дальше берётся из кэша.
 * При изменении файлов приложения увеличьте номер версии ниже.
 */
var VERSION = 'toir-v3';
var SHELL = [
  './',
  'index.html',
  'poisk.html',
  'css/style.css',
  'js/app.js',
  'js/search/engine.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'data/catalog.json'
];
var PDFJS = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION).then(function (c) {
      return c.addAll(SHELL).then(function () {
        // pdf.js — сразу, если есть сеть; иначе закэшируется при первом чтении PDF
        return Promise.all(PDFJS.map(function (u) { return c.add(u).catch(function () {}); }));
      });
    }).then(function () { return self.skipWaiting(); })
  );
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
  if (e.request.method !== 'GET') return;

  if (url.origin === 'https://cdnjs.cloudflare.com' && url.pathname.indexOf('/ajax/libs/pdf.js/') === 0) {
    // pdf.js: кэш → сеть (с сохранением в кэш)
    e.respondWith(
      caches.match(e.request.url).then(function (hit) {
        return hit || fetch(e.request).then(function (res) {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(e.request.url, copy); });
          return res;
        });
      })
    );
    return;
  }
  if (url.origin !== location.origin) return; // остальные внешние ссылки (Диск, шрифты) не трогаем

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
