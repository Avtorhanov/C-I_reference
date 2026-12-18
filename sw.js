/* Service worker: приложение работает без интернета.
 * Оболочка приложения (справочник index.html и стенд поиска poisk.html) берётся из кэша.
 * Модуль чтения PDF (pdf.js 3.11.174, js/pdfjs/) и шрифты (fonts/) лежат в приложении — сеть не нужна (с toir-v17).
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
 * toir-v16: 3D — «Принцип работы» у всех шаблонов, единый вид (токены), разбор документа проверен на 8 руководствах.
 * toir-v17: pdf.js 3.11.174 (js/pdfjs/) и шрифты IBM Plex (fonts/) в приложении — без cdnjs и Google Fonts.
 * toir-v18: диапазоны 3051CD из таблиц, изоляция узлов, подвижный разрез и управление сигналом во весь экран.
 * toir-v19: библиотека деталей 3D (js/model3d/detali.js, detali/), перепадчик и датчик давления из деталей по портам;
 *           освещение окружения, физические материалы, тень и контур (js/vendor/three/jsm).
 */
var VERSION = 'toir-v21';
var OCR_CACHE = 'toir-ocr-1';   // модели — в своём кэше: при обновлении приложения 40 МБ не скачиваются заново
var SHELL = [
  './',
  'index.html',
  'poisk.html',
  'css/app.css',
  'css/fonts.css',
  'js/pdfjs/pdf.min.js',
  'js/pdfjs/pdf.worker.min.js',
  'fonts/ibm-plex-mono-cyrillic-500-normal.woff2',
  'fonts/ibm-plex-mono-cyrillic-600-normal.woff2',
  'fonts/ibm-plex-mono-latin-500-normal.woff2',
  'fonts/ibm-plex-mono-latin-600-normal.woff2',
  'fonts/ibm-plex-sans-cyrillic-400-normal.woff2',
  'fonts/ibm-plex-sans-cyrillic-500-normal.woff2',
  'fonts/ibm-plex-sans-cyrillic-600-normal.woff2',
  'fonts/ibm-plex-sans-latin-400-normal.woff2',
  'fonts/ibm-plex-sans-latin-500-normal.woff2',
  'fonts/ibm-plex-sans-latin-600-normal.woff2',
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
  'js/model3d/shablony/termopreobrazovatel.json',
  'js/model3d/shablony/klapan-pozicioner.json',
  'js/model3d/sim/klapan-pozicioner.js',
  'js/model3d/sim/raschet.js',
  'js/model3d/sim/paneli.js',
  'js/model3d/sim/termopreobrazovatel.js',
  'js/model3d/shablony/manometr.json',
  'js/model3d/sim/raschet.js',
  'js/model3d/sim/paneli.js',
  'js/model3d/sim/manometr.js',
  'js/model3d/pribory/rosemount-3051cd.json',
  'js/vendor/three/three.module.min.js',
  'js/vendor/three/OrbitControls.js',
  'js/model3d/detali.js',
  'js/model3d/detali/index.json',
  'js/model3d/detali/flanec-koplanarnyj.json',
  'js/model3d/detali/flanec-koplanarnyj.js',
  'js/model3d/detali/sensornyj-modul.json',
  'js/model3d/detali/sensornyj-modul.js',
  'js/model3d/detali/korpus-elektroniki.json',
  'js/model3d/detali/korpus-elektroniki.js',
  'js/model3d/detali/korpus-cilindricheskij.json',
  'js/model3d/detali/korpus-cilindricheskij.js',
  'js/model3d/detali/indikator.json',
  'js/model3d/detali/indikator.js',
  'js/model3d/detali/kabelnyj-vvod.json',
  'js/model3d/detali/kabelnyj-vvod.js',
  'js/model3d/detali/blok-3v.json',
  'js/model3d/detali/klapannyj-blok.js',
  'js/model3d/detali/blok-5v.json',
  'js/model3d/detali/impulsnaya-trubka.json',
  'js/model3d/detali/impulsnaya-trubka.js',
  'js/model3d/detali/shtucer.json',
  'js/model3d/detali/shtucer.js',
  'js/model3d/detali/suzhayushchee-ustrojstvo.json',
  'js/model3d/detali/suzhayushchee-ustrojstvo.js',
  'js/model3d/detali/truba-s-flancami.json',
  'js/model3d/detali/truba-s-flancami.js',
  'js/model3d/detali/tablichka.json',
  'js/model3d/detali/tablichka.js',
  'js/model3d/detali/ventil-igolchatyj.json',
  'js/model3d/detali/ventil-igolchatyj.js',
  'js/model3d/detali/zazhimnoe-soedinenie.json',
  'js/model3d/detali/zazhimnoe-soedinenie.js',
  'js/model3d/detali/zond-termo.json',
  'js/model3d/detali/zond-termo.js',
  'js/model3d/detali/protochnaya-chast.json',
  'js/model3d/detali/protochnaya-chast.js',
  'js/model3d/detali/telo-obtekaniya.json',
  'js/model3d/detali/telo-obtekaniya.js',
  'js/model3d/detali/sensor-vihrej.json',
  'js/model3d/detali/sensor-vihrej.js',
  'js/model3d/detali/stojka.json',
  'js/model3d/detali/stojka.js',
  'js/model3d/detali/korpus-gazoanalizatora.json',
  'js/model3d/detali/korpus-gazoanalizatora.js',
  'js/model3d/detali/izmeritelnyj-modul.json',
  'js/model3d/detali/izmeritelnyj-modul.js',
  'js/model3d/detali/kolpak-sensora.json',
  'js/model3d/detali/kolpak-sensora.js',
  'js/model3d/detali/kronshtejn.json',
  'js/model3d/detali/kronshtejn.js',
  'js/model3d/detali/truba-izmeritelnaya.json',
  'js/model3d/detali/truba-izmeritelnaya.js',
  'js/model3d/detali/preobrazovatel-uz.json',
  'js/model3d/detali/preobrazovatel-uz.js',
  'js/model3d/detali/stojka-konvertora.json',
  'js/model3d/detali/stojka-konvertora.js',
  'js/model3d/detali/korpus-pryamougolnyj.json',
  'js/model3d/detali/korpus-pryamougolnyj.js',
  'js/model3d/detali/korobka-klemmnaya.json',
  'js/model3d/detali/korobka-klemmnaya.js',
  'js/model3d/detali/kronshtejn-konvertora.json',
  'js/model3d/detali/kronshtejn-konvertora.js',
  'js/model3d/detali/kabel-signalnyj.json',
  'js/model3d/detali/kabel-signalnyj.js',
  'js/model3d/detali/gilza-zashchitnaya.json',
  'js/model3d/detali/gilza-zashchitnaya.js',
  'js/model3d/detali/udlinitel-nippel.json',
  'js/model3d/detali/udlinitel-nippel.js',
  'js/model3d/detali/golovka-soedinitelnaya.json',
  'js/model3d/detali/golovka-soedinitelnaya.js',
  'js/model3d/detali/chuvstvitelnyj-element.json',
  'js/model3d/detali/chuvstvitelnyj-element.js',
  'js/model3d/detali/korpus-klapana.json',
  'js/model3d/detali/korpus-klapana.js',
  'js/model3d/detali/kryshka-salnik.json',
  'js/model3d/detali/kryshka-salnik.js',
  'js/model3d/detali/shtok.json',
  'js/model3d/detali/shtok.js',
  'js/model3d/detali/rama-bugel.json',
  'js/model3d/detali/rama-bugel.js',
  'js/model3d/detali/mim.json',
  'js/model3d/detali/mim.js',
  'js/model3d/detali/uzel-obratnoj-svyazi.json',
  'js/model3d/detali/uzel-obratnoj-svyazi.js',
  'js/model3d/detali/pozicioner.json',
  'js/model3d/detali/pozicioner.js',
  'js/model3d/detali/korpus-manometra.json',
  'js/model3d/detali/korpus-manometra.js',
  'js/model3d/detali/trubka-burdona.json',
  'js/model3d/detali/trubka-burdona.js',
  'js/model3d/detali/silfon.json',
  'js/model3d/detali/silfon.js',
  'js/model3d/detali/peredatochnyj-mekhanizm.json',
  'js/model3d/detali/peredatochnyj-mekhanizm.js',
  'js/model3d/detali/cifferblat-strelka.json',
  'js/model3d/detali/cifferblat-strelka.js',
  'js/vendor/three/jsm/environments/RoomEnvironment.js',
  'js/vendor/three/jsm/geometries/RoundedBoxGeometry.js',
  'js/vendor/three/jsm/utils/BufferGeometryUtils.js',
  'js/vendor/three/jsm/postprocessing/EffectComposer.js',
  'js/vendor/three/jsm/postprocessing/RenderPass.js',
  'js/vendor/three/jsm/postprocessing/ShaderPass.js',
  'js/vendor/three/jsm/postprocessing/OutlinePass.js',
  'js/vendor/three/jsm/postprocessing/OutputPass.js',
  'js/vendor/three/jsm/postprocessing/Pass.js',
  'js/vendor/three/jsm/postprocessing/MaskPass.js',
  'js/vendor/three/jsm/shaders/CopyShader.js',
  'js/vendor/three/jsm/shaders/OutputShader.js',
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

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION).then(function (c) {
      return c.addAll(SHELL); // pdf.js и шрифты — в SHELL: лежат в репозитории, сеть не нужна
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
      return Promise.all(keys.filter(function (k) { return /^toir-v\d+$/.test(k) && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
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

  if (url.origin !== location.origin) return; // внешние ссылки (скачивание по ссылке с Диска) не трогаем

  // Модели распознавания: кэш → сеть с сохранением (докачка после оборванной установки)
  if (/\/js\/ocr\/(tesseract|ppocr)\/|\/js\/vendor\/(?!three\/)/.test(url.pathname)) { cacheFirst(e, null, OCR_CACHE); return; }

  // Остальное: кэш → сеть
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request); })
  );
});
