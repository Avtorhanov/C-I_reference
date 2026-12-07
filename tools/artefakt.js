#!/usr/bin/env node
/* Собирает одностраничную копию поиска для артефакта Claude «Офлайн-поиск ТОиР» из poisk.html и движка:
   движок встраивается в страницу, а то, что нужно только PWA на GitHub Pages
   (манифест, иконки, service worker, ссылка «← Каталог»), убирается.
   Распознавания в этой копии нет: модели и движки (~38 МБ двоичных файлов) в артефакт не публикуются,
   к тому же артефакт не отдаёт файлы .onnx и .traineddata. Фото и сканы в копии ищутся по названию.
   Запуск из корня репозитория: node tools/artefakt.js > artefakt.html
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
  '  <a class="back" href="./">← Каталог</a>\n',
  "  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}\n",
  "  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});\n"
]) cut(line, '');
html = html.replace(/^\.back\{[^\n]*\n/m, '');
cut('он загружается при первом открытии страницы, дальше работает без сети.', 'он загружается при первом открытии страницы.');
cut('<script src="js/search/engine.js"></script>', '<script>\n' + engine.replace(/<\/script/gi, '<\\/script') + '</script>');

// распознавание: модуля нет — страница сама пишет, что фото и сканы ищутся по названию
cut('<script src="js/ocr/ocr.js"></script>\n', '');
cut('Файлы читаются, распознаются и ищутся на этом устройстве, на сервер ничего не уходит.', 'Файлы читаются и ищутся на этом устройстве, на сервер ничего не уходит.');
cut('Сканы, фото страниц и шильдиков, подписи на схемах распознаются на этом устройстве (Tesseract и PP-OCRv5): распознанный текст ищется вместе с остальным, ошибки распознавания в одной-двух буквах прощаются.',
  'Распознавание сканов и фото (Tesseract и PP-OCRv5) работает в приложении; в этой копии его нет — модели весят около 38 МБ, — поэтому фото и сканы здесь ищутся по названию.');
process.stdout.write(html);
