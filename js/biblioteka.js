/* Библиотека справочника — ядро без интерфейса.
   Хранение на устройстве (IndexedDB «toir-poisk», та же база, что у стенда poisk.html), чтение PDF, фото и текста,
   распознавание сканов и картинок в фоне (js/ocr/ocr.js), словарь синонимов, выгрузка текста для tests/check.js.
   О ходе работы сообщает событиями: on('status', (текст, вид)), on('ocr', (текст | null, доля)), on('change').
   Служебные поля материала (модель данных не меняют): section — раздел, device — прибор (название),
   note — заметка или неисправность ({ type: 'note' | 'fault', ... }), src — файл на телефоне без копии (APK):
   { uri, name, size, modified, folder, path }; у такого материала в хранилище только текст, сам файл читается с места.
   В APK (android/) есть window.ToirAndroid — выбор файлов и папок телефона, список файлов папки; файл отдаётся по /saf?u=…
   Чтение PDF и очередь распознавания перенесены из poisk.html без изменений логики.
   Файл: js/biblioteka.js. Нужны js/search/engine.js и pdf.js (window.pdfjsLib); js/ocr/ocr.js — по желанию. */
(function () {
  'use strict';
  const { Engine, DEFAULT_SYNONYMS, SYNONYMS_VERSION, cleanOcr } = window.OfflineSearch;
  const PDFJS_WORKER = new URL('js/pdfjs/pdf.worker.min.js', location.href).href; // pdf.js 3.11.174 лежит в репозитории: без сети
  const E = new Engine(), docs = new Map(), files = new Map(), pdfCache = new Map();
  const PDF = () => { const L = window.pdfjsLib; if (L && L.GlobalWorkerOptions && !L.GlobalWorkerOptions.workerSrc) L.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; return L; };
  const OCR = () => window.PageOCR;
  let db = null;

  /* APK: мост к Android (android/…/MainActivity.java). Ответы на выбор файлов и папок приходят в ToirNative._done */
  const NATIVE = window.ToirAndroid || null;
  const nativeWait = new Map(); let nativeN = 0;
  window.ToirNative = { _done(id, res) { const f = nativeWait.get(id); if (f) { nativeWait.delete(id); f(res); } }, _incoming() { emit('incoming'); } };
  const hasNative = m => !!NATIVE && typeof NATIVE[m] === 'function';     // у старого APK новых методов моста нет
  const nativeAsk = (method, ...args) => new Promise(res => { const id = 'n' + (++nativeN); nativeWait.set(id, res); try { NATIVE[method](id, ...args); } catch (e) { nativeWait.delete(id); res(null); } });
  const nativeJson = (method, ...args) => { try { return JSON.parse(NATIVE[method](...args)); } catch (e) { return null; } };
  const safUrl = uri => '/saf?u=' + encodeURIComponent(uri);
  // файлы с телефона в памяти держатся недолго: последние три открытых
  const linkedOrder = [];
  function keepLinked(id, buf) { files.set(id, buf); const i = linkedOrder.indexOf(id); if (i >= 0) linkedOrder.splice(i, 1); linkedOrder.push(id); while (linkedOrder.length > 3) files.delete(linkedOrder.shift()); }
  async function readLinked(uri) { const r = await fetch(safUrl(uri)); if (!r.ok) throw new Error('файла нет на месте'); return r.arrayBuffer(); }

  /* события */
  const subs = {};
  const on = (ev, fn) => { (subs[ev] = subs[ev] || []).push(fn); };
  const emit = (ev, ...a) => (subs[ev] || []).forEach(fn => { try { fn(...a); } catch (e) { console.error(e); } });
  const status = (msg, kind) => emit('status', msg, kind);
  let soon = 0;
  const changed = () => emit('change');
  const changedSoon = () => { if (!soon) soon = setTimeout(() => { soon = 0; changed(); }, 1500); };

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* хранение в браузере */
  function idbOpen() { return new Promise((res, rej) => { try { const r = indexedDB.open('toir-poisk', 1); r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('files'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); }
  function idb(store, mode, fn) { return new Promise((res, rej) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); }
  async function save(doc, buf) { if (!db) return false; try { await idb('docs', 'readwrite', s => s.put(doc)); if (buf) await idb('files', 'readwrite', s => s.put(buf, doc.id)); return true; } catch (e) { return false; } }
  async function fileOf(id) {
    if (files.has(id)) return files.get(id);
    const d = docs.get(id);
    if (d && d.src) {                                   // файл на телефоне — читается с места
      if (!NATIVE) return null;
      try { const b = await readLinked(d.src.uri); keepLinked(id, b); if (d.missing) { delete d.missing; changed(); } return b; }
      catch (e) { if (!d.missing) { d.missing = true; changed(); } return null; }
    }
    if (!db) return null;
    try { const b = await idb('files', 'readonly', s => s.get(id)); if (b) files.set(id, b); return b || null; } catch (e) { return null; }
  }
  function pdfOf(id, buf) { let pp = pdfCache.get(id); if (!pp) { pp = PDF().getDocument({ data: new Uint8Array(buf.slice(0)) }).promise; pdfCache.set(id, pp); } return pp; }

  /* чтение PDF: текст по страницам; строки крупнее основного шрифта помечаются «## » — по ним документ режется на разделы.
     Заодно — какие страницы распознавать: без текста (скан), с крупными картинками или почти без текста (схемы, рисунки). */
  async function pdfText(buf, name) {
    const task = PDF().getDocument({ data: new Uint8Array(buf.slice(0)) }), pdf = await task.promise, pages = [], sizes = new Map(), plan = [], lineY = [];
    try {
      for (let i = 1; i <= pdf.numPages; i++) {
        status(`«${name}»: страница ${i} из ${pdf.numPages}`);
        const page = await pdf.getPage(i), tc = await page.getTextContent(), vp1 = page.getViewport({ scale: 1 });
        let t = '', ly = null, lx = null, ln = 0; const hs = [], ys = [];
        for (const it of tc.items) {
          if (typeof it.str !== 'string') continue;
          const x = it.transform ? it.transform[4] : 0, y = it.transform ? it.transform[5] : 0;
          if (ly !== null && Math.abs(y - ly) > 2) { if (t && !t.endsWith('\n')) { t += '\n'; ln++; } }
          else if (lx !== null && x - lx > 1.5 && it.str && t && !/\s$/.test(t) && !/^\s/.test(it.str)) t += ' ';
          t += it.str;
          if (ys[ln] === undefined && it.str.trim() && it.transform) ys[ln] = Math.round(1000 * vp1.convertToViewportPoint(x, y)[1] / vp1.height) / 1000;
          const h = Math.round(it.height || (it.transform ? Math.hypot(it.transform[2], it.transform[3]) : 0)), n = it.str.trim().length;
          if (n && h) { hs[ln] = Math.max(hs[ln] || 0, h); sizes.set(h, (sizes.get(h) || 0) + n); }
          if (it.hasEOL) { t += '\n'; ln++; }
          if (it.str || !it.hasEOL) { ly = y; lx = x + (it.width || 0); }
        }
        const chars = t.replace(/\s/g, '').length;
        if (chars < 40) plan.push({ p: i - 1, kind: 'scan' });
        else if (chars < 200) plan.push({ p: i - 1, kind: 'figure' });
        else if (chars < 3000) { try { if (await imageCover(page) >= 0.2) plan.push({ p: i - 1, kind: 'figure' }); } catch (e) {} }
        pages.push({ t, hs }); lineY.push(ys); page.cleanup();
      }
    } finally { task.destroy(); }
    return { pages: markHeadings(pages, sizes), plan, lineY };
  }
  // доля страницы под картинками: по списку команд рисования (картинка рисуется в единичный квадрат текущей матрицы)
  async function imageCover(page) {
    const ops = await page.getOperatorList(), O = PDF().OPS, vp = page.getViewport({ scale: 1 }), stack = [];
    let m = [1, 0, 0, 1, 0, 0], area = 0;
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    const IMG = new Set([O.paintImageXObject, O.paintInlineImageXObject, O.paintImageXObjectRepeat, O.paintJpegXObject].filter(x => x !== undefined));
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], a = ops.argsArray[i];
      if (fn === O.save) stack.push(m);
      else if (fn === O.restore) m = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === O.transform) m = mul(m, a);
      else if (fn === O.paintFormXObjectBegin) { stack.push(m); if (a && a[0] && a[0].length === 6) m = mul(m, a[0]); }
      else if (fn === O.paintFormXObjectEnd) m = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (IMG.has(fn)) area += Math.abs(m[0] * m[3] - m[1] * m[2]);
    }
    return Math.min(1, area / (vp.width * vp.height));
  }
  // прямоугольники растровых картинок страницы в координатах вида vp: [x0, y0, x1, y1]
  async function imageRects(page, vp) {
    const ops = await page.getOperatorList(), O = PDF().OPS, stack = [], out = [];
    let m = [1, 0, 0, 1, 0, 0];
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    const IMG = new Set([O.paintImageXObject, O.paintInlineImageXObject, O.paintImageXObjectRepeat, O.paintJpegXObject].filter(x => x !== undefined));
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], a = ops.argsArray[i];
      if (fn === O.save) stack.push(m);
      else if (fn === O.restore) m = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === O.transform) m = mul(m, a);
      else if (fn === O.paintFormXObjectBegin) { stack.push(m); if (a && a[0] && a[0].length === 6) m = mul(m, a[0]); }
      else if (fn === O.paintFormXObjectEnd) m = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (IMG.has(fn)) {
        const xs = [m[4], m[0] + m[4], m[2] + m[4], m[0] + m[2] + m[4]], ys = [m[5], m[1] + m[5], m[3] + m[5], m[1] + m[3] + m[5]];
        // углы — через матрицу вида (convertToViewportRectangle в новых pdf.js нет)
        const T = vp.transform, px = xs.map((x, k) => T[0] * x + T[2] * ys[k] + T[4]), py = xs.map((x, k) => T[1] * x + T[3] * ys[k] + T[5]);
        out.push([Math.min(...px), Math.min(...py), Math.max(...px), Math.max(...py)]);
      }
    }
    return out;
  }
  // преобладающий насыщенный цвет участка (корпус на фото): номер цвета модели (как PAINTS в js/model3d/viewer.js) и доля точек
  function paintOf(g, x, y, w, h) {
    if (w < 8 || h < 8) return null;
    const d = g.getImageData(x, y, w, h).data, cnt = { 0: 0, 1: 0, 3: 0, 4: 0, 6: 0 }; let n = 0;
    for (let i = 0; i < d.length; i += 16) {
      const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), v = mx, sat = mx ? (mx - mn) / mx : 0;
      if (mn > 0.9) continue;   // белый фон страницы и фото не считаем
      n++;
      if (sat < 0.38 || v < 0.28) continue;
      let hue = mx === mn ? 0 : mx === r ? 60 * (((gg - b) / (mx - mn)) % 6) : mx === gg ? 60 * ((b - r) / (mx - mn) + 2) : 60 * ((r - gg) / (mx - mn) + 4); if (hue < 0) hue += 360;
      const k = hue < 14 || hue >= 340 ? 3 : hue < 38 ? 6 : hue < 68 ? 1 : hue < 170 ? 4 : hue < 255 ? 0 : -1;
      if (k >= 0) cnt[k]++;
    }
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
    if (n < 200 || top[0][1] / n < 0.08 || top[0][1] < 1.6 * top[1][1]) return null;
    return { i: +top[0][0], share: +(top[0][1] / n).toFixed(3) };
  }
  // картинки устройства для 3D-модели: страницы из разбора документа (рисунок с подписями деталей, «внешний вид», обложка).
  // Снимок шириной до 640 точек, обрезанный по растровым картинкам страницы, а у чертежа — по рисунку без полей и колонтитулов.
  // Обложка берётся, только если на ней фото (картинки на 10 % страницы и больше). Цвет корпуса — по фото. Модель данных не меняется:
  // справочник кладёт результат рядом с 3D-моделью (localStorage toir-3d-pics-<id>). → [{ p, src, photo, color }]
  async function picturesFromPdf(pdf, wanted, max = 3) {
    const out = [];
    for (const p of wanted) {
      if (out.length >= max || p < 1 || p > pdf.numPages) continue;
      try {
        const page = await pdf.getPage(p), v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(2, 900 / v1.width) });
        // картинки от 3 % страницы; фон на всю страницу (подложка, скан) рамкой не считается
        const rects = (await imageRects(page, vp)).filter(r => { const a = (r[2] - r[0]) * (r[3] - r[1]) / (vp.width * vp.height); return a > 0.03 && a < 0.85; });
        const cover = rects.reduce((a, r) => a + (r[2] - r[0]) * (r[3] - r[1]), 0) / (vp.width * vp.height);
        if (p === 1 && cover < 0.1) { page.cleanup(); continue; }
        const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: g, viewport: vp }).promise; page.cleanup();
        let box;
        if (rects.length && cover >= 0.08) {
          const big = Math.max(...rects.map(r => (r[2] - r[0]) * (r[3] - r[1]))), use = rects.filter(r => (r[2] - r[0]) * (r[3] - r[1]) >= big * 0.2);
          box = [Math.min(...use.map(r => r[0])), Math.min(...use.map(r => r[1])), Math.max(...use.map(r => r[2])), Math.max(...use.map(r => r[3]))];
        } else {   // чертёж: рамка непустых точек без верхних и нижних 6 % страницы
          const y0 = Math.floor(c.height * 0.06), y1 = Math.floor(c.height * 0.94), d = g.getImageData(0, y0, c.width, y1 - y0).data;
          let bx0 = c.width, by0 = c.height, bx1 = 0, by1 = 0;
          for (let y = 0; y < y1 - y0; y += 2) for (let x = 0; x < c.width; x += 2) { const i = (y * c.width + x) * 4; if (d[i] < 225 || d[i + 1] < 225 || d[i + 2] < 225) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y + y0 < by0) by0 = y + y0; if (y + y0 > by1) by1 = y + y0; } }
          box = bx1 > bx0 ? [bx0, by0, bx1, by1] : [0, 0, c.width, c.height];
        }
        const pad = 6, x0 = Math.max(0, Math.floor(box[0] - pad)), yy0 = Math.max(0, Math.floor(box[1] - pad)), x1 = Math.min(c.width, Math.ceil(box[2] + pad)), yy1 = Math.min(c.height, Math.ceil(box[3] + pad));
        const color = rects.length ? paintOf(g, x0, yy0, x1 - x0, yy1 - yy0) : null;
        const k = Math.min(1, 640 / (x1 - x0)), o = document.createElement('canvas'); o.width = Math.max(1, Math.round((x1 - x0) * k)); o.height = Math.max(1, Math.round((yy1 - yy0) * k));
        o.getContext('2d').drawImage(c, x0, yy0, x1 - x0, yy1 - yy0, 0, 0, o.width, o.height);
        out.push({ p, src: o.toDataURL('image/jpeg', 0.72), photo: rects.length > 0, color });
        c.width = c.height = 0;
      } catch (e) { if (window.TOIR_DEBUG) console.error("docPictures", p, e && e.message); }
    }
    return out;
  }
  async function docPictures(doc, wanted, max) {
    if (!doc || doc.kind !== 'pdf' || !PDF()) return [];
    const buf = await fileOf(doc.id); if (!buf) return [];
    return picturesFromPdf(await pdfOf(doc.id, buf), wanted, max);
  }
  function markHeadings(pages, sizes) {
    let body = 0, most = 0;
    for (const [h, n] of sizes) if (n > most) { most = n; body = h; }                        // основной шрифт — им набрано больше всего текста
    const head = (l, h) => body > 0 && h >= body * 1.2 && l.length >= 3 && l.length <= 90 && /\p{L}\p{L}/u.test(l) && !/[,;]$/.test(l) && !l.startsWith('#');
    let all = 0, heads = 0, hchars = 0;
    for (const p of pages) p.t.split('\n').forEach((l, i) => { const x = l.trim(); all += x.length; if (x && head(x, p.hs[i] || 0)) { heads++; hchars += x.length; } });
    const use = heads > 0 && (heads <= 3 || hchars <= all * 0.3);                            // крупного текста слишком много — это не заголовки
    return pages.map(p => (use ? p.t.split('\n').map((l, i) => (l.trim() && head(l.trim(), p.hs[i] || 0) ? '## ' + l.trim() : l)).join('\n') : p.t));
  }
  const isImage = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name);
  // прямоугольник в координатах PDF → пиксели холста (через точки: так работает и в новых версиях pdf.js)
  function vpRect(vp, it) {
    const x = it.transform[4], y = it.transform[5], w = it.width || 0, h = it.height || Math.hypot(it.transform[2], it.transform[3]);
    const a = vp.convertToViewportPoint(x, y), b = vp.convertToViewportPoint(x + w, y + h);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  }

  /* добавление файлов: meta — { section, device }; onDoc(doc) вызывается для каждого добавленного материала.
     В списке — File (копия в хранилище) или файл телефона { uri, name, size, mime, modified } (APK: только текст, без копии) */
  const kindOfFile = f => { const t = f.type || f.mime || '', isPdf = /\.pdf$/i.test(f.name) || t === 'application/pdf'; return { isPdf, img: !isPdf && isImage({ name: f.name, type: t }) }; };
  async function readFile(f, isPdf, img) {
    // текст материала: страницы PDF, план распознавания; buf — содержимое файла (у файла телефона — только на время чтения)
    let pages, buf = null, plan = [], lineY = null;
    if (f.uri) buf = await readLinked(f.uri);
    if (isPdf) {
      if (!PDF()) throw new Error('модуль чтения PDF не загрузился. Откройте приложение один раз при интернете');
      status(`Читаю «${f.name}»…`); if (!buf) buf = await f.arrayBuffer(); ({ pages, plan, lineY } = await pdfText(buf, f.name));
    } else if (img) { if (!buf) buf = await f.arrayBuffer(); pages = ['']; plan = [{ p: 0, kind: 'photo' }]; }
    else pages = [buf ? new TextDecoder('utf-8').decode(buf) : await f.text()];
    return { pages, buf, plan, lineY };
  }
  const srcOf = f => ({ uri: f.uri, name: f.name, size: f.size || 0, modified: f.modified || 0, ...(f.folder ? { folder: f.folder } : {}), ...(f.path ? { path: f.path } : {}) });
  async function addFiles(list, meta = {}, onDoc) {
    let queued = 0; const added = [];
    for (const f of list) {
      const { isPdf, img } = kindOfFile(f);
      try {
        const { pages, buf, plan, lineY } = await readFile(f, isPdf, img);
        const name = f.name === 'image.jpg' || /^camera/i.test(f.name) ? 'Фото ' + new Date().toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : f.name.replace(/\.[^.]+$/, '');
        const doc = { id: uid(), name, kind: isPdf ? 'pdf' : img ? 'image' : 'text', pages, added: Date.now(), size: f.size };
        if (meta.section) doc.section = meta.section;
        if (meta.device) doc.device = meta.device;
        if (img) doc.mime = f.type || f.mime || 'image/jpeg';
        if (f.uri) doc.src = srcOf(f);
        if (lineY) doc.lineY = lineY;
        if (plan.length) { doc.ocr = pages.map(() => ''); doc.ocrLines = pages.map(() => null); doc.ocrPlan = plan; }
        if (onDoc) { try { onDoc(doc); } catch (e) { console.error(e); } }
        docs.set(doc.id, doc); E.addDoc(doc);
        if (buf) { if (doc.src) keepLinked(doc.id, buf); else files.set(doc.id, buf); }
        const kept = await save(doc, doc.src ? null : buf);
        added.push(doc);
        if (plan.length && OCR()) { for (const j of plan) enqueue(doc.id, j.p, j.kind); queued += plan.length; }
        const scans = plan.filter(j => j.kind === 'scan').length, figs = plan.length - scans;
        const what = img ? (OCR() ? 'фото — распознаю текст' : 'фото') : isPdf ? `${pages.length} стр.${scans ? `, сканов ${scans}` : ''}${figs ? `, страниц с картинками ${figs}` : ''}` : '';
        status(`«${doc.name}» ${doc.src ? 'подключён — файл остаётся на телефоне' : 'добавлен'}${what ? ': ' + what : ''}.${plan.length && !OCR() ? ' Распознавания здесь нет — фото и сканы ищутся по названию.' : ''}${kept ? '' : ' Сохранить на устройстве не удалось — после закрытия добавьте заново.'}`, kept ? 'ok' : 'warn');
        changed();
      } catch (e) { status(`Не удалось прочитать «${f.name}»: ${e.message || e}`, 'err'); }
    }
    changed();
    if (queued) runQueue();
    return added;
  }

  /* заметка и неисправность: note = { type: 'note', title, text } | { type: 'fault', desc, fix, tools, safety, cond } */
  const line1 = s => String(s || '').trim().split('\n')[0].slice(0, 80);
  function noteText(n, device) {
    if (n.type === 'fault') return [
      device ? 'Прибор: ' + device : '', 'Неисправность: ' + (n.desc || '').trim(),
      'Устранение и причины: ' + ((n.fix || '').trim() || 'не найдено'),
      n.tools ? 'Инструменты и запчасти: ' + n.tools.trim() : '', n.safety ? 'Меры безопасности: ' + n.safety.trim() : '',
      n.cond ? 'Условия эксплуатации: ' + n.cond.trim() : ''].filter(Boolean).join('\n');
    return [(n.text || '').trim(), device ? 'Прибор: ' + device : ''].filter(Boolean).join('\n');
  }
  function noteName(n) { return n.type === 'fault' ? line1(n.desc) || 'Неисправность' : (n.title || '').trim() || line1(n.text) || 'Заметка'; }
  async function saveNote(n, meta = {}, id) {
    const doc = id && docs.get(id) ? docs.get(id) : { id: uid(), kind: 'note', added: Date.now() };
    doc.note = n; doc.name = noteName(n);
    doc.section = meta.section || undefined; doc.device = meta.device || undefined;
    doc.pages = [noteText(n, doc.device)]; doc.changed = Date.now();
    docs.set(doc.id, doc); E.addDoc(doc);
    const kept = await save(doc); changed();
    return { doc, kept };
  }

  /* правка и удаление */
  async function update(doc, reindex) {
    if (doc.kind === 'note' && doc.note) doc.pages = [noteText(doc.note, doc.device)], reindex = true;
    if (reindex) E.addDoc(doc);
    const kept = await save(doc); changed(); return kept;
  }
  async function remove(id) {
    docs.delete(id); files.delete(id); pdfCache.delete(id); E.removeDoc(id);
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].id === id) queue.splice(i, 1);
    if (db) { try { await idb('docs', 'readwrite', s => s.delete(id)); await idb('files', 'readwrite', s => s.delete(id)); } catch (err) {} }
    changed();
  }
  // возврат удалённого (кнопка «Вернуть»): файл держится в памяти, пока не закрыто приложение
  async function restore(doc, buf) {
    docs.set(doc.id, doc); E.addDoc(doc); if (buf) files.set(doc.id, buf);
    await save(doc, doc.src ? null : buf); changed();
  }

  /* файлы и папки телефона (APK) */
  // файл перечитан (новая редакция на месте): текст, разделы и распознавание — заново, раздел, прибор и записи остаются
  async function refreshLinked(doc, f) {
    const { isPdf, img } = kindOfFile({ name: f.name || doc.src.name, mime: f.mime });
    const src = srcOf({ ...doc.src, ...f });
    const { pages, buf, plan, lineY } = await readFile({ ...src, mime: f.mime }, isPdf, img);
    Object.assign(doc, { pages, src, changed: Date.now() }); delete doc.missing;
    delete doc.ocr; delete doc.ocrLines; delete doc.ocrPlan; delete doc.ocrAt; delete doc.lineY;
    if (lineY) doc.lineY = lineY;
    if (plan.length) { doc.ocr = pages.map(() => ''); doc.ocrLines = pages.map(() => null); doc.ocrPlan = plan; }
    pdfCache.delete(doc.id); keepLinked(doc.id, buf);
    E.addDoc(doc); await save(doc);
    if (plan.length && OCR()) { for (const j of plan) enqueue(doc.id, j.p, j.kind); runQueue(); }
    changed();
  }
  // файл переместили или переименовали — указать его заново; другой размер — значит, другая редакция: перечитать
  async function relink(doc, f) {
    if (!f) return false;
    if (doc.src && f.size && doc.src.size && f.size !== doc.src.size) { await refreshLinked(doc, f); return true; }
    doc.src = srcOf({ ...f, folder: doc.src && doc.src.folder, path: doc.src && doc.src.path }); delete doc.missing;
    files.delete(doc.id); pdfCache.delete(doc.id);
    await save(doc); changed(); return true;
  }
  const FOLD_KEY = 'toir-papki';
  function folders() { try { const v = JSON.parse(localStorage.getItem(FOLD_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function saveFolders(v) { try { localStorage.setItem(FOLD_KEY, JSON.stringify(v)); } catch (e) {} }
  const native = !NATIVE ? null : {
    pickFiles: multiple => nativeAsk('pickFiles', !!multiple),          // → [{ uri, name, size, mime, modified }] | null
    pickFolder: async () => { const f = await nativeAsk('pickFolder'); if (f) { const l = folders().filter(x => x.uri !== f.uri); l.push({ uri: f.uri, name: f.name, added: Date.now() }); saveFolders(l); } return f; },
    listFolder: uri => nativeJson('listFolder', uri),                   // → все файлы папки и вложенных | null (доступа нет)
    fileInfo: uri => nativeJson('fileInfo', uri),
    // отправить файл через меню телефона (Telegram, Nearby Share, почта…) → true | false | null (метода нет)
    share: (name, text) => hasNative('shareText') ? nativeAsk('shareText', name, text) : Promise.resolve(null),
    // скачать по ссылке без ограничений браузера → { uri, name, size, mime } | { error } | null (метода нет)
    download: url => hasNative('download') ? nativeAsk('download', url) : Promise.resolve(null),
    // файл, открытый в справочнике из другого приложения («Открыть с помощью», «Поделиться») → content-ссылка | ''
    incoming: () => { try { return hasNative('incoming') ? String(NATIVE.incoming() || '') : ''; } catch (e) { return ''; } },
    readUri: uri => readLinked(uri),
    folders,
    forgetFolder(uri) { saveFolders(folders().filter(x => x.uri !== uri)); try { NATIVE.releaseFolder(uri); } catch (e) {} }
  };

  /* распознавание в фоне: очередь страниц. Сначала сканы (Tesseract), потом фото и картинки (PP-OCRv5),
     в конце — сканы, которые Tesseract прочитал неуверенно (ещё раз PP-OCRv5): движок меняется реже, памяти нужно меньше. */
  const ENG_KEY = 'toir-ocr-engine';
  let engPref = 'auto'; try { engPref = localStorage.getItem(ENG_KEY) || 'auto'; } catch (e) {}
  const queue = []; let running = false, stopToken = 0, doneCount = 0, totalCount = 0, currentId = null, okCount = 0, errCount = 0, fellBack = '', lastMsg = '';
  const order = j => (j.engine === 'pp' ? 2 : j.kind === 'scan' ? 0 : 1);
  function enqueue(id, p, kind, engine) {
    if (queue.some(j => j.id === id && j.p === p && j.engine === engine)) return null;
    const j = { id, p, kind, engine }; queue.push(j); totalCount++;
    queue.sort((a, b) => order(a) - order(b));
    return j;
  }
  function ocrBar(msg, frac) { lastMsg = msg || ''; emit('ocr', msg, Math.max(0, Math.min(1, frac || 0))); }
  async function pageCanvas(doc, p) {
    // страница PDF или фото → холст для распознавания; у PDF ещё рамки строк текстового слоя (их распознавать не нужно)
    const buf = await fileOf(doc.id); if (!buf) throw new Error('файл не найден в хранилище');
    if (doc.kind === 'image') {
      const bmp = await createImageBitmap(new Blob([buf], { type: doc.mime || 'image/jpeg' }));
      return { src: bmp, boxes: [], done: () => bmp.close && bmp.close() };
    }
    const pdf = await pdfOf(doc.id, buf);
    const page = await pdf.getPage(p + 1), v1 = page.getViewport({ scale: 1 });
    const s = Math.min(2200 / v1.width, Math.sqrt(9e6 / (v1.width * v1.height))), vp = page.getViewport({ scale: s });
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    const tc = await page.getTextContent(), boxes = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim() || !it.transform) continue;
      const [x1, y1, x2, y2] = vpRect(vp, it);
      boxes.push([x1 / c.width, y1 / c.height, x2 / c.width, y2 / c.height]);
    }
    page.cleanup();
    return { src: c, boxes, done: () => { c.width = c.height = 0; } };
  }
  // строка распознанного текста, которая лежит на тексте страницы (его и так видно поиску), отбрасывается
  function overText(l, boxes) {
    const area = Math.max(1e-9, (l.x1 - l.x0) * (l.y1 - l.y0)); let cover = 0;
    for (const b of boxes) { const w = Math.min(l.x1, b[2]) - Math.max(l.x0, b[0]), h = Math.min(l.y1, b[3]) - Math.max(l.y0, b[1]); if (w > 0 && h > 0) cover += w * h; }
    return cover / area >= 0.5;
  }
  async function runQueue() {
    if (running || !OCR()) return;
    running = true; const token = ++stopToken;
    try {
      while (queue.length && token === stopToken) {
        const j = queue.shift(), doc = docs.get(j.id); currentId = j.id;
        if (!doc || !doc.ocrPlan) { doneCount++; continue; }
        const plan = doc.ocrPlan.find(x => x.p === j.p); if (!plan || (plan.done && !j.engine && !j.force)) { doneCount++; continue; }
        const head = `«${doc.name}»${doc.kind === 'pdf' ? `, с. ${j.p + 1}` : ''}`, base = doneCount / Math.max(1, totalCount);
        ocrBar(`Распознаю ${head}…`, base);
        let pc = null;
        try {
          pc = await pageCanvas(doc, j.p);
          const t0 = performance.now();
          const res = await OCR().recognize(pc.src, {
            kind: j.kind, engine: j.engine || engPref, switchOk: false, abort: () => token !== stopToken,
            stage: t => ocrBar(`${head}: ${t.replace(/…$/, '')}…`, base), progress: v => ocrBar(lastMsg, base + v / Math.max(1, totalCount))
          });
          if (token !== stopToken) break;
          let lines = res.lines;
          if (j.kind === 'figure') lines = lines.filter(l => !overText(l, pc.boxes));
          lines = lines.map(l => ({ ...l, t: cleanOcr(l.t).trim() })).filter(l => l.t);
          doc.ocr[j.p] = lines.map(l => l.t).join('\n'); doc.ocrLines[j.p] = lines;
          if (j.kind === 'figure' && lines.length && doc.lineY && doc.lineY[j.p]) {
            // текст картинки встаёт после последней строки страницы, которая стоит выше картинки
            const top = Math.min(...lines.map(l => l.y0)), ys = doc.lineY[j.p];
            let k = 0; ys.forEach((y, n) => { if (y !== null && y !== undefined && y <= top) k = n + 1; });
            (doc.ocrAt = doc.ocrAt || [])[j.p] = k;
          }
          Object.assign(plan, { done: true, engine: res.engine, conf: res.conf, sec: Math.round((performance.now() - t0) / 100) / 10 });
          if (res.weak) enqueue(doc.id, j.p, j.kind, 'pp');           // Tesseract прочитал неуверенно — ещё раз PP-OCRv5 в конце очереди
          if (res.fallback) fellBack = res.engine === 'pp' ? 'Tesseract не запустился — читает PP-OCRv5.' : 'PP-OCRv5 не запустился — читает Tesseract.';
          okCount++;
          E.addDoc(doc); await save(doc);
        } catch (e) {
          if (token !== stopToken) break;
          console.warn('ТОиР: распознавание', e);
          Object.assign(plan, { done: true, error: String(e.message || e) });
          errCount++;
          status(`${head}: распознать не получилось — ${e.message || e}`, 'warn');
          await save(doc);
        } finally { if (pc) pc.done(); }
        doneCount++;
        changedSoon();
      }
    } finally {
      running = false; currentId = null;
      if (token === stopToken) {
        ocrBar(null);
        if (okCount || errCount) status(`${okCount ? `Распознано страниц и фото: ${okCount}. Текст ищется вместе с остальным.` : ''}${errCount ? ` Не распознано: ${errCount} — «Распознать» в карточке повторит.` : ''}${fellBack ? ' ' + fellBack : ''}`.trim(), errCount ? 'warn' : 'ok');
        doneCount = totalCount = okCount = errCount = 0; fellBack = '';
      }
      changed();
    }
  }
  function stopOcr() {
    stopToken++; queue.length = 0; doneCount = totalCount = okCount = errCount = 0; running = false;
    if (OCR()) OCR().dispose();
    ocrBar(null); status('Распознавание остановлено. Продолжить — «Распознать» в карточке материала или в настройках.', 'warn'); changed();
  }
  const ocrPending = d => !!(d.ocrPlan && d.ocrPlan.some(j => !j.done || j.error));
  const inQueue = id => queue.some(j => j.id === id) || currentId === id;
  function recognizeDoc(id) {
    const d = docs.get(id); if (!d || !d.ocrPlan || !OCR()) return 0;
    let n = 0; for (const j of d.ocrPlan) if (!j.done || j.error) { delete j.error; if (enqueue(d.id, j.p, j.kind)) n++; }
    runQueue(); changed(); return n;
  }
  function recognizeAll() { let n = 0; for (const d of docs.values()) if (ocrPending(d) && !inQueue(d.id)) n += recognizeDoc(d.id); return n; }
  // «Распознать страницу»: страница с текстом — читаются только картинки и схемы; без текста — вся страница
  async function recognizePage(id, p) {
    const d = docs.get(id); if (!d || !OCR()) return;
    const kind = d.kind === 'image' ? 'photo' : (String(d.pages[p] || '').replace(/\s/g, '').length < 40 ? 'scan' : 'figure');
    if (!d.ocrPlan) { d.ocrPlan = []; d.ocr = d.pages.map(() => ''); d.ocrLines = d.pages.map(() => null); }
    let plan = d.ocrPlan.find(j => j.p === p); if (!plan) { plan = { p, kind }; d.ocrPlan.push(plan); }
    plan.done = false; delete plan.error;
    const j = enqueue(d.id, p, kind) || queue.find(x => x.id === d.id && x.p === p); if (j) j.force = true;
    await runQueue();
    // очередь уже шла — ждём, пока дойдёт до этой страницы
    while (!plan.done && (running || queue.length)) await new Promise(r => setTimeout(r, 400));
  }
  function setEngine(v) { engPref = v; try { localStorage.setItem(ENG_KEY, v); } catch (e) {} }

  /* словарь синонимов: свой хранится в браузере; новые строки стандартного словаря дописываются к нему один раз */
  const SYN_KEY = 'toir-poisk-synonyms', SYN_VER = 'toir-poisk-synonyms-version';
  let synSaved = null, synVer = 1, synAdded = 0;
  try { synSaved = localStorage.getItem(SYN_KEY); synVer = +(localStorage.getItem(SYN_VER) || 1); } catch (e) {}
  let synActive = synSaved || DEFAULT_SYNONYMS;
  if (synSaved && synVer < SYNONYMS_VERSION) {
    const have = new Set(synSaved.split(/\r?\n/).map(s => s.trim()));
    const add = DEFAULT_SYNONYMS.split('\n').filter(l => l.trim() && !have.has(l.trim()));
    if (add.length) { synActive = synSaved.replace(/\s+$/, '') + '\n' + add.join('\n'); synAdded = add.filter(l => l.includes('=')).length; }
    try { localStorage.setItem(SYN_KEY, synActive); localStorage.setItem(SYN_VER, String(SYNONYMS_VERSION)); } catch (e) {}
  }
  E.setSynonyms(synActive);
  function setSynonyms(text) {
    synActive = text; E.setSynonyms(synActive);
    try { localStorage.setItem(SYN_KEY, synActive); localStorage.setItem(SYN_VER, String(SYNONYMS_VERSION)); } catch (e) {}
    changed();
  }

  /* выгрузка текста библиотеки и словаря в JSON — для проверки поиска на своих вопросах (tests/check.js) */
  async function exportText() {
    const list = [...docs.values()];
    if (!list.length) { status('Библиотека пуста — выгружать нечего.', 'warn'); return; }
    const now = new Date(), day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const data = { app: 'toir-spravochnik', kind: 'biblioteka', version: 2, exported: now.toISOString(), synonyms: synActive,
      docs: list.map(d => ({ id: d.id, name: d.name, kind: d.kind, pages: d.pages, ...(d.ocr ? { ocr: d.ocr, ocrPlan: d.ocrPlan.map(j => ({ p: j.p, kind: j.kind })) } : {}), ...(d.ocrAt ? { ocrAt: d.ocrAt } : {}), ...(d.section ? { section: d.section } : {}), ...(d.device ? { device: d.device } : {}), added: d.added })) };
    const name = `biblioteka-${day}.json`, blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const done = `Выгружен текст ${list.length} материалов и словарь. Файл можно прислать для проверки поиска.`;
    if (NATIVE) {                                              // APK: файл сохраняется через окно выбора места
      const ok = await nativeAsk('saveText', name, JSON.stringify(data));
      status(ok ? done : 'Выгрузка отменена.', ok ? 'ok' : 'warn'); return;
    }
    let dl = null;
    try { if (window.claude && window.claude.use) dl = await window.claude.use('downloads'); } catch (e) { dl = null; }
    if (dl) {
      try { await dl.save({ filename: name, data: blob }); status(done, 'ok'); }
      catch (e) { status(e && e.code === 'declined' ? 'Выгрузка отменена.' : 'Сохранить файл здесь не получилось — откройте приложение в браузере.', 'warn'); }
      return;
    }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    status(done, 'ok');
  }

  /* обмен между телефонами: пакет «toir-obmen» — записи, текст документов (и по желанию сами файлы), словарь.
     Слияние ничего не стирает: новое добавляется, у совпавшей записи остаётся более свежая правка, файлы — только недостающие. */
  const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = t => { const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  const DROP = new Set(['src', 'missing']);
  async function bundleDocs(opt = {}) {
    const out = []; let bytes = 0;
    for (const d of docs.values()) {
      const note = d.kind === 'note';
      if (!note && !opt.docs) continue;
      const o = {}; for (const k of Object.keys(d)) if (!DROP.has(k)) o[k] = d[k];
      if (!note && opt.files) { const buf = await fileOf(d.id); if (buf) { o.file = b64(buf); bytes += buf.byteLength; } }
      out.push(o);
    }
    return { docs: out, bytes, synonyms: synActive };
  }
  async function mergeDocs(list) {
    const st = { added: 0, updated: 0, same: 0, files: 0 };
    for (const inc of list || []) {
      if (!inc || !inc.id || !inc.kind || !Array.isArray(inc.pages)) continue;
      const file = inc.file ? unb64(inc.file) : null, d = {}; for (const k of Object.keys(inc)) if (k !== 'file' && !DROP.has(k)) d[k] = inc[k];
      const ex = docs.get(d.id);
      if (!ex) {
        docs.set(d.id, d); E.addDoc(d); if (file) { files.set(d.id, file); st.files++; }
        await save(d, file); st.added++; continue;
      }
      const newer = (d.changed || d.added || 0) > (ex.changed || ex.added || 0);
      if (newer) {
        for (const k of ['name', 'note', 'section', 'device', 'pages', 'changed', 'ocr', 'ocrLines', 'ocrPlan', 'ocrAt']) if (d[k] !== undefined) ex[k] = d[k];
        E.addDoc(ex); st.updated++;
      } else st.same++;
      const needFile = file && !ex.src && !(await fileOf(ex.id));
      if (needFile) { files.set(ex.id, file); st.files++; }
      if (newer || needFile) await save(ex, needFile ? file : null);
    }
    changed();
    return st;
  }
  function mergeSynonyms(text) {
    if (!text || typeof text !== 'string') return 0;
    const have = new Set(synActive.split(/\r?\n/).map(x => x.trim()));
    const add = text.split(/\r?\n/).map(x => x.trim()).filter(x => x && !have.has(x));
    if (add.length) setSynonyms(synActive.replace(/\s+$/, '') + '\n' + add.join('\n'));
    return add.filter(l => l.includes('=')).length;
  }
  // сохранить или отправить текст файлом: APK — окно выбора места, браузер — загрузка
  async function saveFile(name, text, mime) {
    if (NATIVE) return !!(await nativeAsk('saveText', name, text));
    const blob = new Blob([text], { type: mime || 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  }

  async function init() {
    let stored = true;
    // APK: поток pdf.js — из blob (запросы изнутри потоков WebView не всегда проходят через приложение)
    if (NATIVE && PDF()) { try { const t = await (await fetch('/pdfjs/pdf.worker.min.js')).text(); PDF().GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([t], { type: 'text/javascript' })); } catch (e) { console.warn('ТОиР: pdf.worker', e); } }
    try {
      db = await idbOpen();
      const all = await idb('docs', 'readonly', s => s.getAll());
      for (const d of all || []) { docs.set(d.id, d); E.addDoc(d); }
    } catch (e) { db = null; stored = false; status('Хранилище браузера недоступно: материалы будут доступны до закрытия приложения.', 'warn'); }
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    changed();
    return { stored, synAdded };
  }

  window.Biblioteka = {
    E, docs, on, init, addFiles, saveNote, update, remove, restore, fileOf, pdfOf, vpRect, isImage, native, relink, refreshLinked, docPictures, picturesFromPdf,
    get hasPdf() { return !!PDF(); }, get hasOcr() { return !!OCR(); },
    get engine() { return engPref; }, setEngine, recognizeDoc, recognizeAll, recognizePage, stopOcr, ocrPending, inQueue,
    get synonyms() { return synActive; }, setSynonyms, DEFAULT_SYNONYMS, exportText, bundleDocs, mergeDocs, mergeSynonyms, saveFile,
    async storageInfo() { try { return navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { return null; } }
  };
})();
