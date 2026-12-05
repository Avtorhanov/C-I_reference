#!/usr/bin/env node
/* Стенд распознавания ТОиР-справочника: страницы синтетической библиотеки рисуются, «сканируются» или «фотографируются»
   (наклон, размытие, шум, JPEG, перспектива, неровный свет) и читаются модулем js/ocr/ocr.js в Chromium — тем же кодом,
   что на телефоне. Считается: доля ошибок в знаках (CER), сколько слов и чисел прочитано, время на страницу.
   Запуск из корня репозитория (нужны Node и Playwright с Chromium; свой Chrome — переменная CHROME):
     node tools/ocr-stend/run.js                                   все профили, режим «Авто»
     node tools/ocr-stend/run.js --profiles photo,scheme --engines tess,pp,auto
     node tools/ocr-stend/run.js --library tests/fixtures/sintetika-ocr.json   библиотека из распознанного текста
                                                                   (для node tests/check.js --lib …)
     node tools/ocr-stend/run.js --shots /tmp/shots                картинки страниц с рамками строк
   Время — на компьютере; телефон считает в 2–4 раза дольше. Файл: tools/ocr-stend/run.js. */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..', '..');
const S = require(path.join(ROOT, 'js/search/engine.js'));
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const PROFILES = {
  scan300: { render: { dpi: 300 }, deg: { rot: 0.35, blur: 0.5, noise: 10, jpeg: 0.75, seed: 3 }, kind: 'scan', title: 'скан 300 dpi' },
  scan200: { render: { dpi: 200 }, deg: { rot: -0.7, blur: 0.5, noise: 12, jpeg: 0.65, seed: 5 }, kind: 'scan', title: 'скан 200 dpi' },
  scanBad: { render: { dpi: 150 }, deg: { rot: 1.5, blur: 1.0, noise: 22, jpeg: 0.45, seed: 19 }, kind: 'scan', title: 'плохой скан 150 dpi' },
  scanSkew: { render: { dpi: 300 }, deg: { rot: 4, blur: 0.5, noise: 10, jpeg: 0.75, seed: 17 }, kind: 'scan', title: 'скан криво, 4°' },
  photo: { render: { dpi: 200 }, deg: { persp: 0.06, rot: 2.0, blur: 0.7, light: 0.4, noise: 8, maxSide: 1600, jpeg: 0.8, seed: 7 }, kind: 'photo', title: 'фото страницы' },
  photoHard: { render: { dpi: 200 }, deg: { persp: 0.15, rot: 7, blur: 0.9, light: 0.55, noise: 9, maxSide: 1600, jpeg: 0.75, seed: 11 }, kind: 'photo', title: 'фото под углом' },
  scheme: { scheme: true, deg: { rot: 0, blur: 0.4, noise: 6, jpeg: 0.85, seed: 13 }, kind: 'figure', title: 'схема с подписями' }
};
const FONTS = { 'dd-test': 'Liberation Serif', 'np-test': 'Liberation Sans', 'px-200': 'Liberation Sans', 'kt-test': 'DejaVu Sans' };
const profiles = opt('--profiles', 'scan300,scan200,photo,photoHard,scheme').split(',');
const engines = opt('--engines', 'auto').split(',');
const libPath = path.resolve(opt('--lib', path.join(ROOT, 'tests/fixtures/sintetika.js')));
const lib = /\.js$/.test(libPath) ? require(libPath) : JSON.parse(fs.readFileSync(libPath, 'utf8'));
const shotsDir = opt('--shots', null), libraryOut = opt('--library', null), outPath = opt('--out', null);

const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[–—−]/g, '-').replace(/[«»“”"]/g, '"').replace(/\s+/g, ' ').trim();
function lev(a, b) {
  let p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[b.length];
}
const words = s => S.tokenize(norm(s)).map(x => x.t).filter(t => /^\p{L}{4,}$/u.test(t));
function metrics(ocr, truth) {
  const a = norm(ocr), b = norm(truth), tw = words(truth), ow = new Set(words(ocr)), of = new Set([...ow].map(S.family));
  const nums = norm(truth).match(/\d+(?:[.,]\d+)?/g) || [], on = new Set(norm(ocr).match(/\d+(?:[.,]\d+)?/g) || []);
  return { cer: lev(a, b) / Math.max(1, b.length), words: tw.filter(w => ow.has(w)).length / Math.max(1, tw.length), stems: tw.filter(w => of.has(S.family(w))).length / Math.max(1, tw.length), nums: nums.filter(n => on.has(n)).length / Math.max(1, nums.length) };
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };
const serve = port => new Promise(res => {
  const srv = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(ROOT)) { rsp.writeHead(403); rsp.end(); return; }
    fs.stat(f, (err, st) => {
      if (err || !st.isFile()) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Content-Length': st.size });
      fs.createReadStream(f).pipe(rsp);
    });
  });
  srv.listen(port, '127.0.0.1', () => res(srv));
});

(async () => {
  const srv = await serve(8766);
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('[ошибка страницы]', e.message));
  await page.goto('http://127.0.0.1:8766/tools/ocr-stend/stend.html');
  if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
  const rows = [], ocrPages = new Map();
  const say = (p, d, i, e, shot, r, m) => console.log(`${p.padEnd(9)} ${d.padEnd(8)} с.${String(i).padEnd(2)} ${e.padEnd(4)}→${(r.engine || '?').padEnd(4)} ${String(shot.w + '×' + shot.h).padEnd(9)} ${(r.ms / 1000).toFixed(1).padStart(5)} с  CER ${(m.cer * 100).toFixed(1).padStart(5)} %  слова ${(m.words * 100).toFixed(0).padStart(3)} %  основы ${(m.stems * 100).toFixed(0).padStart(3)} %  числа ${(m.nums * 100).toFixed(0).padStart(3)} %`);
  for (const prof of profiles) {
    const P = PROFILES[prof]; if (!P) throw new Error('Нет профиля ' + prof);
    const jobs = P.scheme ? [{ doc: 'scheme', i: 1 }] : lib.docs.filter(d => d.kind === 'pdf').flatMap(d => d.pages.map((t, i) => ({ doc: d.id, d, i: i + 1, t })));
    for (const job of jobs) {
      const shot = P.scheme ? await page.evaluate(g => window.stend.schemeShot(g), P.deg)
        : await page.evaluate(([t, r, g]) => window.stend.page(t, r, g), [job.t, { ...P.render, font: FONTS[job.doc] || 'Liberation Serif' }, P.deg]);
      for (const e of engines) {
        const r = await page.evaluate(([id, o]) => window.stend.run(id, o), [shot.id, { kind: P.kind, engine: e }]);
        const m = metrics(r.text, shot.truth);
        rows.push({ prof, doc: job.doc, page: job.i, engine: e, used: r.engine, ms: r.ms, conf: r.conf, ...m, text: r.text, lines: r.lines.length });
        say(prof, job.doc, job.i, e, shot, r, m);
        if (shotsDir && (job.i === 1 || P.scheme)) {
          const url = await page.evaluate(([id, l]) => window.stend.boxes(id, l), [shot.id, r.lines]);
          fs.writeFileSync(path.join(shotsDir, `${prof}-${job.doc}-${job.i}-${e}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
        }
        if (libraryOut && !P.scheme) ocrPages.set(`${prof}|${e}|${job.doc}|${job.i}`, r.text);
      }
      await page.evaluate(id => window.stend.drop(id), shot.id);
    }
  }
  console.log('\nСредние по страницам:');
  for (const prof of profiles) for (const e of engines) {
    const r = rows.filter(x => x.prof === prof && x.engine === e); if (!r.length) continue;
    const avg = k => r.reduce((a, x) => a + x[k], 0) / r.length, used = [...new Set(r.map(x => x.used))].join('+');
    console.log(`  ${PROFILES[prof].title.padEnd(18)} ${e.padEnd(4)} (${used.padEnd(7)}) ${(avg('ms') / 1000).toFixed(1).padStart(4)} с/стр  CER ${(avg('cer') * 100).toFixed(1).padStart(4)} %  слова ${(avg('words') * 100).toFixed(0)} %  основы ${(avg('stems') * 100).toFixed(0)} %  числа ${(avg('nums') * 100).toFixed(0)} %`);
  }
  if (outPath) fs.writeFileSync(outPath, JSON.stringify(rows, null, 1));
  if (libraryOut) {
    // библиотека, где страницы документов заменены распознанным текстом (профиль и движок — первые из списка)
    const docs = lib.docs.map(d => d.kind !== 'pdf' ? d : { ...d, pages: [], ocr: d.pages.map((_, i) => ocrPages.get(`${profiles[0]}|${engines[0]}|${d.id}|${i + 1}`) || '') });
    fs.writeFileSync(libraryOut, JSON.stringify({ app: 'toir-spravochnik', kind: 'biblioteka', version: 2, opisanie: `Синтетическая библиотека, страницы прочитаны распознаванием: ${PROFILES[profiles[0]].title}, движок ${engines[0]}.`, docs }, null, 1));
    console.log('\nБиблиотека из распознанного текста: ' + libraryOut);
  }
  await browser.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
