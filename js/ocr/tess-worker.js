/* ТОиР-справочник · распознавание страниц документов: Tesseract 5 (фоновый поток).
   Взят из Tag list (js/ocr-local/worker.js) и перестроен под страницы документов:
   - один движок rus+eng (только LSTM), без отдельного прохода «только теги»;
   - режимы разметки: 3 — страница (абзацы и колонки), 11 — разрозненные подписи (схемы), 6 — один блок;
   - наклон страницы до ±10° определяется и выравнивается до чтения;
   - в ответе строки со своими рамками и уверенностью — по ним подсвечивается найденное на странице.
   Движок и модели передаёт основной поток (js/ocr/ocr.js): поток сам ничего не скачивает и одинаково
   работает на GitHub Pages, в установленном PWA без сети и в будущем APK.
   Файл: js/ocr/tess-worker.js. */
'use strict';
let T = null, api = null;
const post = m => self.postMessage(m);

async function init({ coreUrl, models }) {
  importScripts(coreUrl);
  T = await self.TesseractCore({
    TesseractProgress(percent) { post({ type: 'progress', value: Math.max(0, Math.min(1, (percent - 30) / 70)) }); }
  });
  for (const { code, data } of models) T.FS.writeFile(`${code}.traineddata`, new Uint8Array(data));
  api = new T.TessBaseAPI();
  if (api.Init(null, 'rus+eng', 1 /* только LSTM */) === -1) throw new Error('Модель rus+eng не загрузилась');
  return { ok: true };
}

function findAngle() {
  // наклон строк определяется только при автоматической разметке страницы
  api.SetVariable('tessedit_pageseg_mode', '3');
  if (api.SetImageFile(1, 0) === 1) throw new Error('Не удалось прочитать изображение');
  api.FindLines();
  const g = api.GetGradient ? api.GetGradient() : api.GetAngle();
  return Math.abs(g) >= 0.004 && Math.abs(g) <= 0.18 ? g : 0;   // больше ~10° — не наклон скана, а повёрнутая страница
}

// TSV Tesseract → строки: {t, c, x0, y0, x1, y1, b, p} в пикселях присланного снимка; порядок — как прочитал движок
function linesFromTsv(tsv) {
  const out = [], idx = new Map();
  for (const row of String(tsv || '').split('\n')) {
    const c = row.split('\t');
    if (c.length < 12 || c[0] !== '5') continue;
    const text = c.slice(11).join('\t').trim(); if (!text) continue;
    const key = c[2] + '.' + c[3] + '.' + c[4], x = +c[6], y = +c[7], w = +c[8], h = +c[9], conf = +c[10];
    let L = idx.get(key);
    if (!L) { L = { words: [], c: 0, x0: x, y0: y, x1: x + w, y1: y + h, b: +c[2], p: +c[3] }; idx.set(key, L); out.push(L); }
    L.words.push(text); L.c += Math.max(0, conf);
    L.x0 = Math.min(L.x0, x); L.y0 = Math.min(L.y0, y); L.x1 = Math.max(L.x1, x + w); L.y1 = Math.max(L.y1, y + h);
  }
  return out.map(L => ({ t: L.words.join(' '), c: Math.round(L.c / L.words.length), x0: L.x0, y0: L.y0, x1: L.x1, y1: L.y1, b: L.b, p: L.p }));
}

function recognize({ image, psm, deskew }) {
  T.FS.writeFile('/input', new Uint8Array(image));
  api.SetVariable('user_defined_dpi', '300');
  api.SetVariable('preserve_interword_spaces', '0');
  const mode = [3, 4, 6, 11, 12].includes(psm) ? psm : 3;
  const angle = deskew !== false && mode === 3 ? findAngle() : 0;
  api.SetVariable('tessedit_pageseg_mode', String(mode));
  if (api.SetImageFile(1, angle) === 1) throw new Error('Не удалось прочитать изображение');
  api.Recognize(null);
  const lines = linesFromTsv(api.GetTSVText(0)), conf = api.MeanTextConf();
  api.Clear();
  return { lines, conf, angle: angle * 180 / Math.PI };
}

self.onmessage = async e => {
  const { id, type, payload } = e.data || {};
  try {
    let result;
    if (type === 'init') result = await init(payload);
    else if (type === 'recognize') result = recognize(payload);
    else throw new Error('Неизвестная команда');
    post({ id, ok: true, result });
  } catch (err) {
    post({ id, ok: false, error: String((err && err.message) || err) });
  }
};
