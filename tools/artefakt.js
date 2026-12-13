#!/usr/bin/env node
/* Собирает одностраничную копию поиска для артефакта Claude «Офлайн-поиск ТОиР» из poisk.html и движка:
   движок встраивается в страницу, а то, что нужно только PWA на GitHub Pages
   (манифест, иконки, service worker, ссылка «← Справочник»), убирается.
   Без ключей распознавания в копии нет: фото и сканы ищутся по названию. Запуск из корня репозитория:
     node tools/artefakt.js > artefakt.html          одна страница, без распознавания
     node tools/artefakt.js --ocr <папка>            страница с распознаванием: <папка>/index.html и рядом
                                                     js/ocr, js/vendor (~45 МБ); публиковать всю папку (publish_files).
   Артефакт не отдаёт .onnx и .traineddata, поэтому модели кладутся текстом base64 (*.b64.txt) и раскодируются
   в копии js/ocr/ocr.js. Остальной код распознавания тот же: всё качает основной поток, потоки — из blob.
   Файл: tools/artefakt.js. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ocrAt = process.argv.indexOf('--ocr'), OCR_DIR = ocrAt > 0 ? path.resolve(process.argv[ocrAt + 1] || '') : null;
if (ocrAt > 0 && !process.argv[ocrAt + 1]) throw new Error('--ocr: нужна папка');
let html = fs.readFileSync(path.join(ROOT, 'poisk.html'), 'utf8');
const engine = fs.readFileSync(path.join(ROOT, 'js/search/engine.js'), 'utf8');

function cut(from, to, all) {
  if (!html.includes(from)) throw new Error('В poisk.html не найдено: ' + from.slice(0, 80));
  html = all ? html.split(from).join(to) : html.replace(from, () => to);
}
// claude:search — описание страницы для поиска по артефактам Claude
cut('<title>Поиск по файлам · ТОиР-справочник</title>', '<title>Офлайн-поиск ТОиР</title>\n' +
  '<meta name="claude:search" content="Офлайн-поиск по своим документам КИПиА и ТОиР: паспортам, руководствам по эксплуатации и заметкам с объекта. ' +
  'Добавляете PDF, TXT и заметки, спрашиваете своими словами и получаете нужный фрагмент с подсветкой, разделом и страницей. ' +
  'Тёмная страница, всё хранится в браузере. Похоже на поиск по библиотеке документов или справочник техника.">');
for (const line of [
  '<meta name="theme-color" content="#07101b">\n',
  '<link rel="manifest" href="manifest.webmanifest">\n',
  '<link rel="icon" href="icons/icon-192.png">\n',
  '<link rel="apple-touch-icon" href="icons/icon-192.png">\n',
  '<meta name="apple-mobile-web-app-capable" content="yes">\n',
  '<meta name="apple-mobile-web-app-title" content="ТОиР">\n',
  '  <a class="back" href="./">← Справочник</a>\n',
  "  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}\n",
  "  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});\n"
]) cut(line, '');
html = html.replace(/^\.back\{[^\n]*\n/m, '');
cut('он загружается при первом открытии страницы, дальше работает без сети.', 'он загружается при первом открытии страницы.');
cut('<script src="js/search/engine.js"></script>', '<script>\n' + engine.replace(/<\/script/gi, '<\\/script') + '</script>');

if (OCR_DIR) {
  // распознавание остаётся: копия js/ocr и js/vendor рядом со страницей. Модели (.traineddata, .onnx) артефакт
  // не отдаёт, поэтому они кладутся текстом base64 (*.b64.txt, +33 % к весу) и раскодируются в копии ocr.js.
  const B64 = /\.(traineddata|onnx)$/;
  const files = ['js/ocr/tess-worker.js', 'js/ocr/pp-worker.js', 'js/ocr/ppocr/ppocrv5_eslav_dict.txt',
    'js/ocr/tesseract/tesseract-core-simd-lstm.wasm.js', 'js/ocr/tesseract/tesseract-core-lstm.wasm.js',
    'js/ocr/tesseract/rus.traineddata', 'js/ocr/tesseract/eng.traineddata',
    'js/ocr/ppocr/PP-OCRv5_mobile_det.onnx', 'js/ocr/ppocr/eslav_PP-OCRv5_mobile_rec.onnx',
    'js/vendor/ort.wasm.min.js', 'js/vendor/ort-wasm-simd.wasm'];
  for (const f of files) {
    const to = path.join(OCR_DIR, B64.test(f) ? f + '.b64.txt' : f);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (B64.test(f)) fs.writeFileSync(to, fs.readFileSync(path.join(ROOT, f)).toString('base64'));
    else fs.copyFileSync(path.join(ROOT, f), to);
  }
  let ocr = fs.readFileSync(path.join(ROOT, 'js/ocr/ocr.js'), 'utf8'), n = 0;
  ocr = ocr.replace(/(\.traineddata|\.onnx)'/g, (m, e) => (n++, e + ".b64.txt'"));
  if (n !== 4) throw new Error('js/ocr/ocr.js: ожидалось 4 адреса моделей, заменено ' + n);
  const from = "    return type === 'text' ? r.text() : r.arrayBuffer();";
  if (!ocr.includes(from)) throw new Error('js/ocr/ocr.js: не найдено место раскодирования в fetchOk');
  ocr = ocr.replace(from, "    if (type !== 'text' && /\\.b64\\.txt$/.test(url)) { const s = atob(await r.text()), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer; }   // модель в артефакте — текстом base64\n" + from);
  fs.writeFileSync(path.join(OCR_DIR, 'js/ocr/ocr.js'), ocr);
  fs.writeFileSync(path.join(OCR_DIR, 'index.html'), html);
  console.log('Записано в ' + OCR_DIR + ': index.html, js/ocr, js/vendor (' + (files.length + 1) + ' файлов)');
  return;
}
// распознавание: модуля нет — страница сама пишет, что фото и сканы ищутся по названию
cut('<script src="js/ocr/ocr.js"></script>\n', '');
cut('Файлы читаются, распознаются и ищутся на этом устройстве, на сервер ничего не уходит.', 'Файлы читаются и ищутся на этом устройстве, на сервер ничего не уходит.');
cut('Сканы, фото страниц и шильдиков, подписи на схемах распознаются на этом устройстве (Tesseract и PP-OCRv5): распознанный текст ищется вместе с остальным, ошибки распознавания в одной-двух буквах прощаются.',
  'Распознавание сканов и фото (Tesseract и PP-OCRv5) работает в приложении; в этой копии его нет — модели весят около 38 МБ, — поэтому фото и сканы здесь ищутся по названию.');
process.stdout.write(html);
