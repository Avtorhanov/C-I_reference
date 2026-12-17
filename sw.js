/* Service worker: приложение работает без интернета.
 * Оболочка приложения (справочник index.html и стенд поиска poisk.html) берётся из кэша.
 * Модуль чтения PDF (pdf.js с cdnjs) кэшируется при первом открытии и дальше берётся из кэша.
 * Распознавание (js/ocr/, js/vendor/, ~40 МБ: Tesseract и PP-OCRv5 с моделями) скачивается в кэш при установке,
 * не задерживая её; если сеть оборвалась — докачивается при первом распознавании и дальше берётся из кэша.
 * При изменении файлов приложения увеличьте номер версии ниже.
 * toir-v4: распознавание сканов, фото и картинок на страницах (js/ocr/), поиск по распознанному тексту.
 * toir-v5: поиск — заголовки по порядку номеров, приложения, колонтитулы глав, название прибора в вопросе, словарь версии 5;
 *          текст распознанной картинки встаёт после заголовка страницы.
 * toir-v7: отрывок — абзац со словами вопроса, просмотр открывает его страницу и подсвечивает его строки; прибор по подписи; словарь 6.
 * toir-v6: PDF со сдвинутой кириллицей («Ɋɭɤɨɜɨɞɫɬɜɨ», битый ToUnicode) чинится в движке и при подсветке в просмотре.
 * toir-v8: артефакт с распознаванием, словарь 6.
 * toir-v10: файлы и папки телефона без копии (APK), «Указать файл заново».
 * toir-v9: справочник и поиск — одно приложение (index.html, js/biblioteka.js, js/spravochnik.js, css/app.css):
 *          разделы одним уровнем, экран поиска с подсказками, страница на весь экран; каталог v1 убран.
 * toir-v12: 3D-стенд (3d.html, js/model3d/, three.js r170 в js/vendor/three) — перепадчик Rosemount 3051CD по шаблону формы;
 *           поиск по ссылке index.html?q=…&pribor=….
 * toir-v13: меню из кнопок (ссылка, поиск, A−/A+, 3D, отправить, настройки), светлая тема, справка, обмен пакетом .toir.json,
 *           3D-модель по документу (js/model3d/analiz.js), полный экран в 3D, диафрагма с вырезом, новая иконка.
 * toir-v14: 3D-принцип по любому документу: ультразвуковой и вихревой расходомеры, газоанализатор (js/model3d/sim/),
 *           выбор вида вручную; у перепадчика — первичный элемент по документации Rosemount (405P, 405C, Annubar).
 * toir-v15: 3D по конструкции из документа — признаки из текста (исполнение, корпус, число лучей, клавиши, вводы…),
 *           подписи к рисункам → названия деталей, рисунки и цвет корпуса из документа; разнесённый вид у всех шаблонов;
 *           новые шаблоны: датчик давления, тепловой (термомассовый) расходомер.
 */
var VERSION = 'toir-v16';
var OCR_CACHE = 'toir-ocr-1';   // модели — в своём кэше: при обновлении приложения 40 МБ не скачиваются заново
var SHELL = [
  './',
  'index.html',
  'poisk.html',
  'css/app.css',
  'js/biblioteka.js',
  'js/spravochnik.js',
  'js/search/engine.js',
  'js/ocr/ocr.js',
  'js/ocr/tess-worker.js',
  'js/ocr/pp-worker.js',
  '3d.html',
  'js/model3d/viewer.js',
  'js/model3d/signal.js',
  'js/model3d/stend.js',
  'js/model3d/analiz.js',
  'js/model3d/shablony/pdt-koplanarnyj.json',
  'js/model3d/shablony/rashodomer-uz.json',
  'js/model3d/shablony/rashodomer-vihr.json',
  'js/model3d/shablony/gazoanalizator.json',
  'js/model3d/shablony/datchik-davleniya.json',
  'js/model3d/shablony/rashodomer-termo.json',
  'js/model3d/sim/raschet.js',
  'js/model3d/sim/paneli.js',
  'js/model3d/pribory/rosemount-3051cd.json',
  'js/vendor/three/three.module.min.js',
  'js/vendor/three/OrbitControls.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-180.png',
  'icons/icon-192-maskable.png',
  'icons/icon-512-maskable.png',
  'icons/favicon-64.png'
];
// Модели распознавания: тяжёлые, поэтому не мешают установке. Сборка Tesseract без SIMD (для старых телефонов)
// скачивается только там, где она нужна.
var OCR_FILES = [
  'js/ocr/tesseract/tesseract-core-simd-lstm.wasm.js',
  'js/ocr/tesseract/rus.traineddata',
  'js/ocr/tesseract/eng.traineddata',
  'js/ocr/ppocr/PP-OCRv5_mobile_det.onnx',
  'js/ocr/ppocr/eslav_PP-OCRv5_mobile_rec.onnx',
  'js/ocr/ppocr/ppocrv5_eslav_dict.txt',
  'js/vendor/ort.wasm.min.js',
  'js/vendor/ort-wasm-simd.wasm'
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
    }).then(function () {
      // модели распознавания — в фоне: установка их не ждёт; уже скачанные не качаются заново
      caches.open(OCR_CACHE).then(function (c) {
        OCR_FILES.forEach(function (u) { c.match(u).then(function (hit) { if (!hit) c.add(u).catch(function () {}); }); });
      });
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION && k !== OCR_CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function cacheFirst(e, key, name) {
  // кэш → сеть (с сохранением в кэш)
  e.respondWith(
    caches.match(key || e.request, { ignoreSearch: true }).then(function (hit) {
      return hit || fetch(e.request).then(function (res) {
        if (res.ok) { var copy = res.clone(); caches.open(name || VERSION).then(function (c) { c.put(key || e.request, copy); }); }
        return res;
      });
    })
  );
}

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  if (url.origin === 'https://cdnjs.cloudflare.com' && url.pathname.indexOf('/ajax/libs/pdf.js/') === 0) { cacheFirst(e, e.request.url); return; }
  if (url.origin !== location.origin) return; // остальные внешние ссылки (Диск, шрифты) не трогаем

  // Модели распознавания: кэш → сеть с сохранением (докачка после оборванной установки)
  if (/\/js\/ocr\/(tesseract|ppocr)\/|\/js\/vendor\//.test(url.pathname)) { cacheFirst(e, null, OCR_CACHE); return; }

  // Остальное: кэш → сеть
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request); })
  );
});
