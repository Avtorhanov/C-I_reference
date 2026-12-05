#!/usr/bin/env node
/* Собирает копию поиска для артефакта Claude «Офлайн-поиск ТОиР» из poisk.html и движка:
   движок встраивается в страницу, а то, что нужно только PWA на GitHub Pages
   (манифест, иконки, service worker, ссылка «← Каталог»), убирается.
   Запуск из корня репозитория:
     node tools/artefakt.js > artefakt.html          одна страница (распознавание в ней не работает: нет файлов моделей)
     node tools/artefakt.js --papka /tmp/artefakt    папка для публикации файлами: страница + распознавание.
       Артефакт отдаёт не все типы файлов (.onnx и .traineddata — нет, .wasm — да), поэтому модели кладутся
       с добавкой «.wasm» к имени, а страница узнаёт новые имена из window.TOIR_OCR_FILES.
   Файл: tools/artefakt.js. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(ROOT, 'poisk.html'), 'utf8');
const engine = fs.readFileSync(path.join(ROOT, 'js/search/engine.js'), 'utf8');

function cut(from, to, all) {
  if (!html.includes(from)) throw new Error('В poisk.html не найдено: ' + from.slice(0, 80));
  html = all ? html.split(from).join(to) : html.replace(from, () => to);
}
cut('<title>Поиск по файлам · ТОиР-справочник</title>', '<title>Офлайн-поиск ТОиР</title>');
for (const line of [
  '<meta name="theme-color" content="#07101b">\n',
  '<link rel="manifest" href="manifest.webmanifest">\n',
  '<link rel="icon" href="icons/icon-192.png">\n',
  '<link rel="apple-touch-icon" href="icons/icon-192.png">\n',
  '<meta name="apple-mobile-web-app-capable" content="yes">\n',
  '<meta name="apple-mobile-web-app-title" content="ТОиР">\n',
  '  <a class="back" href="./">← Каталог</a>\n',
  "  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}\n",
  "  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});\n"
]) cut(line, '');
html = html.replace(/^\.back\{[^\n]*\n/m, '');
cut('он загружается при первом открытии страницы, дальше работает без сети.', 'он загружается при первом открытии страницы.');
cut('<script src="js/search/engine.js"></script>', '<script>\n' + engine.replace(/<\/script/gi, '<\\/script') + '</script>');

const args = process.argv.slice(2), dir = args[args.indexOf('--papka') + 1];
if (!args.includes('--papka')) { process.stdout.write(html); process.exit(0); }
if (!dir) throw new Error('Укажите папку: --papka путь');
const RENAME = { 'js/ocr/tesseract/rus.traineddata': 1, 'js/ocr/tesseract/eng.traineddata': 1, 'js/ocr/ppocr/PP-OCRv5_mobile_det.onnx': 1, 'js/ocr/ppocr/eslav_PP-OCRv5_mobile_rec.onnx': 1 };
const FILES = ['js/ocr/ocr.js', 'js/ocr/tess-worker.js', 'js/ocr/pp-worker.js', 'js/ocr/SOURCES.txt',
  'js/ocr/tesseract/tesseract-core-simd-lstm.wasm.js', 'js/ocr/tesseract/tesseract-core-lstm.wasm.js', 'js/ocr/tesseract/rus.traineddata', 'js/ocr/tesseract/eng.traineddata', 'js/ocr/tesseract/LICENSE-Tesseract.txt',
  'js/ocr/ppocr/PP-OCRv5_mobile_det.onnx', 'js/ocr/ppocr/eslav_PP-OCRv5_mobile_rec.onnx', 'js/ocr/ppocr/ppocrv5_eslav_dict.txt', 'js/ocr/ppocr/LICENSE-PaddleOCR.txt',
  'js/vendor/ort.wasm.min.js', 'js/vendor/ort-wasm-simd.wasm', 'js/vendor/LICENSE-onnxruntime.txt'];
for (const f of FILES) {
  const to = path.join(dir, f + (RENAME[f] ? '.wasm' : ''));
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(ROOT, f), to);
}
const map = { tess: { rus: 'js/ocr/tesseract/rus.traineddata.wasm', eng: 'js/ocr/tesseract/eng.traineddata.wasm' }, pp: { det: 'js/ocr/ppocr/PP-OCRv5_mobile_det.onnx.wasm', rec: 'js/ocr/ppocr/eslav_PP-OCRv5_mobile_rec.onnx.wasm' } };
cut('<script src="js/ocr/ocr.js"></script>', `<script>window.TOIR_OCR_FILES = ${JSON.stringify(map)};</script>\n<script src="js/ocr/ocr.js"></script>`);
fs.writeFileSync(path.join(dir, 'index.html'), html);
console.log(`Папка артефакта: ${dir} (страница и ${FILES.length} файлов распознавания)`);
