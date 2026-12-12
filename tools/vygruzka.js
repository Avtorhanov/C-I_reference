#!/usr/bin/env node
/* Выгрузка библиотеки из poisk.html без телефона: PDF добавляются в настоящую страницу (Chromium через Playwright),
   читаются и распознаются тем же кодом, что на телефоне (режим «Авто»), затем «Библиотека → Выгрузить текст в файл».
   Получается JSON для node tests/check.js --lib … (формат выгрузки: {app, kind, version, synonyms, docs:[…]}).
   Документы добавляются по одному, и следующий ждёт конца распознавания предыдущего — так видно время по каждому.
   pdf.js в песочнице: cdnjs закрыт, вместо 3.11.174 с cdnjs подставляется pdfjs-dist 6.2 (переменная PDFJS — его папка);
   service worker выключен. Модели распознавания отдаются сервером из js/ocr (файлы не открываются).
   Запуск из корня репозитория (Playwright: PLAYWRIGHT=…/node_modules/playwright, свой Chrome — CHROME=…):
     node tools/vygruzka.js --out /home/user/WORK/vygruzki/biblioteka.json /home/user/WORK/pdf
                                                   все PDF папки, с распознаванием «Авто» (долго: десятки минут)
     node tools/vygruzka.js --bez-ocr --out tolko-tekst.json /home/user/WORK/pdf     только текстовый слой
     node tools/vygruzka.js --out vtorichka.json /home/user/WORK/vtorichka \
          --imya "АТОМ_Руководство по эксплуатации.pdf=1752582553-РУСГ…ATOM_версия_1.4.pdf"   своё имя документа
     node tools/vygruzka.js --out dobavka.json TS800.pdf "Преобразователь уровня.pdf"   догрузить отдельные файлы
     node tools/vygruzka.js --slit biblioteka.json dobavka.json [tests/fixtures/obekt.js] --out biblioteka.json
                                                   слить выгрузки (и obekt.js) в одну библиотеку; одноимённые
                                                   документы — из последнего файла; словарь — из первого, где он есть
   Ещё: --tajmaut <мин> — предел распознавания одного документа (по умолчанию 180), --port <n> (8767).
   Рядом с выгрузкой пишется <имя>.svodka.json: по документу страницы, план распознавания, распознано, секунды.
   Файл: tools/vygruzka.js. */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const PDFJS = process.env.PDFJS || '/home/user/WORK/npm/node_modules/pdfjs-dist';

// ---------- ключи ----------
const VALUED = new Set(['--out', '--imya', '--tajmaut', '--port']);
const opts = { out: null, bezOcr: false, imya: new Map(), slit: null, tajmaut: 180, port: 8767, inputs: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--bez-ocr') opts.bezOcr = true;
  else if (a === '--slit') { opts.slit = []; while (args[i + 1] && !args[i + 1].startsWith('--')) opts.slit.push(args[++i]); }
  else if (VALUED.has(a)) {
    const v = args[++i]; if (v === undefined) throw new Error(`Нет значения у ${a}`);
    if (a === '--out') opts.out = v;
    else if (a === '--tajmaut') opts.tajmaut = +v;
    else if (a === '--port') opts.port = +v;
    else { const k = v.indexOf('='); if (k < 1) throw new Error(`--imya "файл.pdf=Своё имя.pdf", а не ${v}`); opts.imya.set(v.slice(0, k).trim(), v.slice(k + 1).trim()); }
  } else opts.inputs.push(a);
}
if (!opts.out) { console.error('Нужен --out файл.json. Справка — в начале tools/vygruzka.js.'); process.exit(2); }

// ---------- слияние выгрузок ----------
function slit(list, out) {
  const read = f => /\.js$/.test(f) ? require(path.resolve(f)) : JSON.parse(fs.readFileSync(f, 'utf8'));
  const byName = new Map(); let synonyms = null; const from = [];
  for (const f of list) {
    const lib = read(f), docs = lib.docs || [];
    if (lib.synonyms && synonyms === null) synonyms = lib.synonyms;
    else if (lib.synonyms && lib.synonyms !== synonyms) console.log(`  ! словарь в ${f} отличается — оставлен словарь из первого файла`);
    for (const d of docs) { if (byName.has(d.name)) console.log(`  ! «${d.name}» есть раньше — взят из ${f}`); byName.set(d.name, d); }
    from.push(`${path.basename(f)} (${docs.length})`);
  }
  const data = { app: 'toir-spravochnik', kind: 'biblioteka', version: 2, exported: new Date().toISOString(), opisanie: 'Слито: ' + from.join(' + '), ...(synonyms ? { synonyms } : {}), docs: [...byName.values()] };
  fs.writeFileSync(out, JSON.stringify(data));
  console.log(`Слито ${data.docs.length} док. из ${list.length} файлов → ${out}`);
}
if (opts.slit) { slit(opts.slit, opts.out); process.exit(0); }

// ---------- список PDF ----------
const files = [];
for (const x of opts.inputs) {
  const st = fs.statSync(x);
  if (st.isDirectory()) fs.readdirSync(x).filter(f => /\.pdf$/i.test(f)).sort((a, b) => a.localeCompare(b, 'ru')).forEach(f => files.push(path.join(x, f)));
  else files.push(x);
}
if (!files.length) { console.error('Нет PDF: укажите файлы или папку.'); process.exit(2); }
for (const k of opts.imya.keys()) if (!files.some(f => path.basename(f) === k)) console.log(`  ! --imya: файла «${k}» нет в списке`);

// ---------- сервер: репозиторий + pdf.js под /__pdfjs/ ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.css': 'text/css' };
const serve = port => new Promise((res, rej) => {
  const srv = http.createServer((req, rsp) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const base = p.startsWith('/__pdfjs/') ? PDFJS : ROOT, f = path.join(base, p.startsWith('/__pdfjs/') ? p.slice(8) : p);
    if (!f.startsWith(base)) { rsp.writeHead(403); rsp.end(); return; }
    if (opts.bezOcr && p === '/js/ocr/ocr.js') { rsp.writeHead(200, { 'Content-Type': MIME['.js'] }); rsp.end('/* распознавание выключено (--bez-ocr) */'); return; }
    fs.stat(f, (err, st) => {
      if (err || !st.isFile()) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Content-Length': st.size });
      fs.createReadStream(f).pipe(rsp);
    });
  });
  srv.on('error', rej); srv.listen(port, '127.0.0.1', () => res(srv));
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
const t = () => new Date().toTimeString().slice(0, 8);
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

(async () => {
  const { chromium } = require(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright');
  const srv = await serve(opts.port), origin = `http://127.0.0.1:${opts.port}`;
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
  const ctx = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true });
  // pdf.js с cdnjs → пустой классический скрипт; сам pdf.js 6.2 (ES-модуль) подключается после загрузки страницы
  await ctx.route(/cdnjs\.cloudflare\.com/, r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '/* pdf.js подставляется tools/vygruzka.js */' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log(`[${t()}] [ошибка страницы] ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /ТОиР/.test(m.text()))) console.log(`[${t()}] [консоль] ${m.text().slice(0, 300)}`); });
  await page.goto(origin + '/poisk.html');
  await page.evaluate(async () => {
    const lib = await import('/__pdfjs/build/pdf.mjs');
    lib.GlobalWorkerOptions.workerSrc = '/__pdfjs/build/pdf.worker.mjs';
    // pdf.js 3.11 декодировал JPX/JBIG2 и рисовал стандартные шрифты сам, 6.2 берёт их отдельными файлами
    const get = lib.getDocument.bind(lib);
    const wrapped = Object.create(lib);
    Object.defineProperty(wrapped, 'getDocument', { value: src => get({ wasmUrl: '/__pdfjs/wasm/', standardFontDataUrl: '/__pdfjs/standard_fonts/', ...src }) });
    window.pdfjsLib = wrapped;
  });
  const hasOcr = await page.evaluate(() => !!window.PageOCR);
  if (!opts.bezOcr && !hasOcr) throw new Error('Модуль распознавания js/ocr/ocr.js не загрузился');
  if (!opts.bezOcr) await page.evaluate(() => document.querySelector('#engSeg [data-eng="auto"]').click());
  console.log(`[${t()}] Страница открыта: ${origin}/poisk.html · pdf.js ${await page.evaluate(() => window.pdfjsLib.version)} · распознавание: ${opts.bezOcr ? 'выключено' : 'Авто'} · файлов: ${files.length}`);

  const svodka = [];
  for (const f of files) {
    const base = path.basename(f), name = opts.imya.get(base) || base, buffer = fs.readFileSync(f);
    const t0 = Date.now();
    await page.evaluate(() => { document.querySelector('#status').textContent = ''; });
    await page.setInputFiles('#file', { name, mimeType: 'application/pdf', buffer });
    // текстовый слой: ждать строки «… добавлен» или «Не удалось прочитать»
    let st = '';
    for (;;) {
      st = await page.$eval('#status', e => e.textContent);
      if (/добавлен|Не удалось прочитать/.test(st)) break;
      if (Date.now() - t0 > 30 * 60e3) throw new Error(`«${name}»: текст не прочитан за 30 мин`);
      await sleep(300);
    }
    const tText = (Date.now() - t0) / 1000;
    console.log(`[${t()}] ${name}: ${st} (${tText.toFixed(1)} с)`);
    // распознавание: ждать, пока полоса очереди не скроется
    const t1 = Date.now(); let lastLog = 0, timedOut = false, hiddenTimes = 0;
    if (!opts.bezOcr) for (;;) {
      const bar = await page.evaluate(() => ({ hidden: document.querySelector('#ocrBar').hidden, msg: document.querySelector('#ocrMsg').textContent }));
      hiddenTimes = bar.hidden ? hiddenTimes + 1 : 0;
      if (hiddenTimes >= 3) break;
      if (Date.now() - lastLog > 60e3 && !bar.hidden) { lastLog = Date.now(); console.log(`[${t()}]   ${bar.msg}  (${mmss((Date.now() - t1) / 1000)})`); }
      if (Date.now() - t1 > opts.tajmaut * 60e3) { timedOut = true; await page.evaluate(() => document.querySelector('#ocrStop').click()); console.log(`[${t()}]   ! тайм-аут ${opts.tajmaut} мин — распознавание остановлено`); break; }
      await sleep(1000);
    }
    const tOcr = opts.bezOcr ? 0 : Math.max(0, (Date.now() - t1) / 1000 - 3);
    // что распознано — из хранилища страницы (IndexedDB), где у плана распознавания есть движок, время и ошибка
    const info = await page.evaluate(async nm => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('toir-poisk', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const all = await new Promise((res, rej) => { const q = db.transaction('docs').objectStore('docs').getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
      db.close();
      const d = all.filter(x => x.name === nm).sort((a, b) => b.added - a.added)[0]; if (!d) return null;
      const plan = d.ocrPlan || [];
      return {
        pages: d.pages.length, plan: plan.length, scans: plan.filter(j => j.kind === 'scan').length, figures: plan.filter(j => j.kind === 'figure').length,
        done: plan.filter(j => j.done && !j.error).length, errors: plan.filter(j => j.error).map(j => `с.${j.p + 1}: ${j.error}`),
        withText: (d.ocr || []).filter(x => x && x.trim()).length, sec: Math.round(plan.reduce((a, j) => a + (j.sec || 0), 0)),
        engines: plan.reduce((m, j) => { if (j.engine) m[j.engine] = (m[j.engine] || 0) + 1; return m; }, {})
      };
    }, name.replace(/\.[^.]+$/, ''));
    const row = { file: base, name, textSec: Math.round(tText), wallOcrSec: Math.round(tOcr), timedOut, ...(info || { error: st }) };
    svodka.push(row);
    if (info) console.log(`[${t()}]   стр. ${info.pages}, к распознаванию ${info.plan} (сканов ${info.scans}, с картинками ${info.figures}), распознано ${info.done}, с текстом ${info.withText}${info.errors.length ? `, ошибок ${info.errors.length}` : ''}, ${mmss(tOcr)}${Object.keys(info.engines).length ? ' · ' + JSON.stringify(info.engines) : ''}`);
  }

  // выгрузка: «Библиотека → Выгрузить текст в файл»
  await page.click('[data-panel="pLib"]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120e3 }), page.click('#libExport')]);
  await dl.saveAs(opts.out);
  const svPath = opts.out.replace(/\.json$/i, '') + '.svodka.json';
  fs.writeFileSync(svPath, JSON.stringify({ made: new Date().toISOString(), ocr: !opts.bezOcr, pdfjs: await page.evaluate(() => window.pdfjsLib.version), docs: svodka }, null, 1));
  console.log(`\nВыгрузка: ${opts.out} · сводка: ${svPath}`);
  console.log('Документ'.padEnd(60) + ' стр.  план  распозн.  время');
  for (const r of svodka) console.log(`${(r.name.length > 59 ? r.name.slice(0, 58) + '…' : r.name).padEnd(60)} ${String(r.pages ?? '—').padStart(4)} ${String(r.plan ?? '—').padStart(5)} ${String(r.done ?? '—').padStart(8)}  ${mmss(r.wallOcrSec)}${r.timedOut ? ' тайм-аут' : ''}`);
  await browser.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
