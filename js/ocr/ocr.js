/* ТОиР-справочник · распознавание текста на сканах, фото и схемах без интернета (OCR).
   Два движка из Tag list, файлы лежат в приложении:
   - Tesseract 5 (WebAssembly), модели rus + eng (js/ocr/tesseract/, ~16 МБ): быстрый и точный на сканах страниц;
   - PP-OCRv5 на ONNX Runtime Web (js/ocr/ppocr/ и js/vendor/, ~23 МБ): фото страниц под углом и в перспективе,
     неровный свет, подписи на схемах в любом направлении. Нужен WebAssembly SIMD (iPhone с iOS 16.4, Android с WebView 91).
   Режим «Авто»: скан страницы читает Tesseract, а если он прочитал неуверенно — PP-OCRv5, и берётся лучшее чтение;
   фото и картинки читает PP-OCRv5. Где PP-OCRv5 не запускается, всё читает Tesseract.
   В памяти держится один движок (вместе ~300 МБ — много для телефона), другой закрывается.
   Ответ: { text, lines: [{t, c, x0, y0, x1, y1, q}], conf, engine, ms, angle, weak } — рамки строк в долях снимка (0…1),
   q — четыре угла строки (x, y по очереди): по ним подсвечивается строка, идущая под углом.
   Файл: js/ocr/ocr.js. В браузере: window.PageOCR. */
(function () {
  'use strict';
  const BASE = new URL('./js/ocr/', document.baseURI).href, VENDOR = new URL('./js/vendor/', document.baseURI).href;
  const FILES = {
    tess: { worker: BASE + 'tess-worker.js', simd: BASE + 'tesseract/tesseract-core-simd-lstm.wasm.js', plain: BASE + 'tesseract/tesseract-core-lstm.wasm.js', rus: BASE + 'tesseract/rus.traineddata', eng: BASE + 'tesseract/eng.traineddata' },
    pp: { worker: BASE + 'pp-worker.js', ort: VENDOR + 'ort.wasm.min.js', wasm: VENDOR + 'ort-wasm-simd.wasm', det: BASE + 'ppocr/PP-OCRv5_mobile_det.onnx', rec: BASE + 'ppocr/eslav_PP-OCRv5_mobile_rec.onnx', dict: BASE + 'ppocr/ppocrv5_eslav_dict.txt' }
  };
  // Своя раскладка файлов (копия для артефакта Claude, где у моделей другие расширения): window.TOIR_OCR_FILES = { tess: {...}, pp: {...} }
  const OVER = (typeof window !== 'undefined' && window.TOIR_OCR_FILES) || {};
  for (const k of ['tess', 'pp']) if (OVER[k]) for (const [f, u] of Object.entries(OVER[k])) FILES[k][f] = new URL(u, document.baseURI).href;
  const IDLE_MS = 90000;            // движок закрывается, если им не пользуются полторы минуты
  const PP_PIXELS = 8.5e6;          // больше — снимок для PP-OCRv5 уменьшается (память телефона)
  const TESS_PIXELS = 14e6;         // предел холста для Tesseract (iPhone — около 16,7 Мп)
  const LETTER = 26;                // высота буквы, на которой Tesseract читает лучше всего, px

  function simd() {
    try { return typeof WebAssembly === 'object' && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; }
  }
  const supported = () => ({ tess: typeof WebAssembly === 'object' && typeof Worker === 'function', pp: typeof Worker === 'function' && simd() });
  async function fetchOk(url, type) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Не найден файл распознавания ${url.split('/').pop()} (HTTP ${r.status})`);
    return type === 'text' ? r.text() : r.arrayBuffer();
  }

  /* ---------- фоновые потоки ---------- */
  const engines = {};
  function engine(name) {
    if (engines[name]) return engines[name];
    const E = engines[name] = { name, worker: null, ready: null, pending: new Map(), seq: 0, idle: 0, current: 0 };
    E.touch = () => { clearTimeout(E.idle); E.idle = setTimeout(() => { if (!E.pending.size) dispose(name); else E.touch(); }, IDLE_MS); };
    E.call = (type, payload, transfer, onProgress) => new Promise((resolve, reject) => {
      const id = ++E.seq; E.pending.set(id, { resolve, reject, onProgress }); E.current = id;
      E.worker.postMessage({ id, type, payload }, transfer || []);
    });
    return E;
  }
  function dispose(name) {
    for (const n of name ? [name] : Object.keys(engines)) {
      const E = engines[n]; if (!E) continue;
      clearTimeout(E.idle);
      const err = new Error('Распознавание остановлено.'); for (const p of E.pending.values()) p.reject(err); E.pending.clear();
      try { E.worker && E.worker.terminate(); } catch (e) {}
      E.worker = null; E.ready = null;
    }
  }
  function start(name, stage) {
    const E = engine(name); E.touch();
    if (E.ready) return E.ready;
    for (const other of Object.keys(engines)) if (other !== name) dispose(other);   // один движок в памяти
    const mine = E.ready = (async () => {
      stage && stage(name === 'pp' ? 'Запускаю распознавание (PP-OCRv5)…' : 'Запускаю распознавание (Tesseract)…');
      const F = FILES[name];
      let src, init, transfer;
      if (name === 'tess') {
        const [w, core, rus, eng] = await Promise.all([fetchOk(F.worker, 'text'), fetchOk(simd() ? F.simd : F.plain, 'text'), fetchOk(F.rus), fetchOk(F.eng)]);
        src = w; init = { coreUrl: URL.createObjectURL(new Blob([core], { type: 'text/javascript' })), models: [{ code: 'rus', data: rus }, { code: 'eng', data: eng }] }; transfer = [rus, eng];
      } else {
        const [w, ort, wasm, det, rec, dict] = await Promise.all([fetchOk(F.worker, 'text'), fetchOk(F.ort, 'text'), fetchOk(F.wasm), fetchOk(F.det), fetchOk(F.rec), fetchOk(F.dict, 'text')]);
        src = w; init = { ortUrl: URL.createObjectURL(new Blob([ort], { type: 'text/javascript' })), wasm, det, rec, dict }; transfer = [wasm, det, rec];
      }
      // поток создаётся из blob и сам ничего не скачивает — так он работает и без сети, и в APK
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      E.worker = new Worker(url);
      E.worker.onmessage = e => {
        const m = e.data || {};
        if (m.type === 'progress') { const p = E.pending.get(m.id || E.current); p && p.onProgress && p.onProgress(m.value); return; }
        const p = E.pending.get(m.id); if (!p) return;
        E.pending.delete(m.id); m.ok ? p.resolve(m.result) : p.reject(new Error(m.error));
      };
      E.worker.onerror = e => { const err = new Error(e.message || 'Ошибка распознавания'); for (const p of E.pending.values()) p.reject(err); E.pending.clear(); };
      try { await E.call('init', init, transfer); }
      finally { URL.revokeObjectURL(url); URL.revokeObjectURL(init.coreUrl || init.ortUrl); }
      return true;
    })();
    mine.catch(() => { if (E.ready === mine) { E.ready = null; try { E.worker && E.worker.terminate(); } catch (e) {} E.worker = null; } });
    return mine;
  }

  /* ---------- снимок ---------- */
  function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  // Средняя высота букв на снимке (px снимка): уменьшенная копия → порог по местному среднему → пятна, похожие на буквы.
  function letterHeight(source, R) {
    const k = Math.min(1, 1000 / Math.max(R.w, R.h)), w = Math.max(1, Math.round(R.w * k)), h = Math.max(1, Math.round(R.h * k));
    const c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(source, R.x, R.y, R.w, R.h, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, n = w * h, gray = new Float32Array(n); c.width = c.height = 0;
    for (let i = 0, j = 0; j < n; i += 4, j++) gray[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    const r = Math.max(6, Math.round(Math.min(w, h) / 30)), m = new Uint8Array(n);
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const mean = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        m[y * w + x] = gray[y * w + x] < mean * 0.82 && mean - gray[y * w + x] > 12 ? 1 : 0; } }
    const lab = new Int32Array(n), stack = [], hs = []; let id = 0;
    for (let i = 0; i < n; i++) {
      if (!m[i] || lab[i]) continue; lab[i] = ++id; stack.push(i);
      let cnt = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      while (stack.length) { const j = stack.pop(), x = j % w, y = (j - x) / w; cnt++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && m[j - 1] && !lab[j - 1]) { lab[j - 1] = id; stack.push(j - 1); }
        if (x < w - 1 && m[j + 1] && !lab[j + 1]) { lab[j + 1] = id; stack.push(j + 1); }
        if (y > 0 && m[j - w] && !lab[j - w]) { lab[j - w] = id; stack.push(j - w); }
        if (y < h - 1 && m[j + w] && !lab[j + w]) { lab[j + w] = id; stack.push(j + w); } }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, fill = cnt / (bw * bh);
      if (bh >= 4 && bh <= h * 0.15 && bw <= bh * 3 && bw >= 2 && fill > 0.12 && fill < 0.95) hs.push(bh);
    }
    if (hs.length < 15) return 0;
    hs.sort((a, b) => a - b);
    return hs[hs.length >> 1] / k;
  }
  // Снимок для Tesseract: масштаб «буква ≈ 26 px», серый, выравнивание фона по блокам (тень, блик, неровный свет),
  // мягкое растяжение контраста (на почти пустой странице шум бумаги не должен стать «буквами»).
  async function prepTess(source, R) {
    const lh = letterHeight(source, R);
    let s = lh ? LETTER / lh : 2000 / R.w;
    s = Math.max(0.5, Math.min(3, s, Math.sqrt(TESS_PIXELS / (R.w * R.h))));
    const c = canvasOf(R.w * s, R.h * s), w = c.width, h = c.height, g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high';
    g.drawImage(source, R.x, R.y, R.w, R.h, 0, 0, w, h);
    const im = g.getImageData(0, 0, w, h), d = im.data, n = w * h, gray = new Uint8ClampedArray(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) gray[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    // фон: самая светлая точка блока (это бумага), сглаженная по соседним блокам
    const B = Math.max(16, Math.round((lh ? lh * s : LETTER) * 2.5)), gw = Math.ceil(w / B), gh = Math.ceil(h / B), bg = new Float32Array(gw * gh);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = ((y / B) | 0) * gw + ((x / B) | 0), v = gray[y * w + x]; if (v > bg[k]) bg[k] = v; }
    const sm = new Float32Array(gw * gh);
    for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) { let sum = 0, cnt = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = by + dy, xx = bx + dx; if (yy < 0 || xx < 0 || yy >= gh || xx >= gw) continue; sum += bg[yy * gw + xx]; cnt++; }
      sm[by * gw + bx] = Math.max(40, sum / cnt); }
    const hist = new Uint32Array(256);
    for (let y = 0; y < h; y++) {
      const fy = Math.max(0, Math.min(gh - 1, (y + 0.5) / B - 0.5)), y0 = fy | 0, y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.max(0, Math.min(gw - 1, (x + 0.5) / B - 0.5)), x0 = fx | 0, x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0;
        const b = (sm[y0 * gw + x0] * (1 - tx) + sm[y0 * gw + x1] * tx) * (1 - ty) + (sm[y1 * gw + x0] * (1 - tx) + sm[y1 * gw + x1] * tx) * ty;
        const v = Math.min(255, gray[y * w + x] * 235 / b) | 0; gray[y * w + x] = v; hist[v]++;
      }
    }
    let lo = 0, hi = 255, acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.01) { lo = v; break; } }
    acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.01) { hi = v; break; } }
    if (hi - lo < 160) lo = hi - 160;
    const span = Math.max(1, hi - lo);
    for (let i = 0, j = 0; j < n; i += 4, j++) { const v = Math.max(0, Math.min(255, (gray[j] - lo) * 255 / span)); d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    g.putImageData(im, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png')); c.width = c.height = 0;
    return { buf: await blob.arrayBuffer(), s, w, h };
  }
  function prepPP(source, R) {
    const s = Math.min(1, Math.sqrt(PP_PIXELS / Math.max(1, R.w * R.h))), c = canvasOf(R.w * s, R.h * s), w = c.width, h = c.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    g.drawImage(source, R.x, R.y, R.w, R.h, 0, 0, w, h);
    const buf = g.getImageData(0, 0, w, h).data.buffer; c.width = c.height = 0;
    return { buf, s, w, h };
  }
  // Большая сторона снимка для детектора PP-OCRv5: 1280 px (~230 МБ памяти потока), на телефоне с малой памятью
  // (или где 1280 однажды не хватило памяти) — 960 px (~150 МБ).
  const SIDE_KEY = 'toir-ocr-pp-side';
  function ppSide() {
    try { if (localStorage.getItem(SIDE_KEY) === '960') return 960; } catch (e) {}
    return navigator.deviceMemory && navigator.deviceMemory <= 2 ? 960 : 1280;
  }

  /* ---------- чтение ---------- */
  // строки → доли снимка; у Tesseract рамки после выравнивания наклона поворачиваются обратно
  function norm(lines, W, H, angleDeg) {
    const a = (angleDeg || 0) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), cx = W / 2, cy = H / 2;
    const rot = (x, y) => (a ? [cx + (x - cx) * cs - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * cs] : [x, y]);
    return lines.map(l => {
      // четырёхугольник строки: у PP-OCRv5 — свой (строка под углом), у Tesseract — рамка, повёрнутая обратно на угол наклона
      const ps = l.q ? [[l.q[0], l.q[1]], [l.q[2], l.q[3]], [l.q[4], l.q[5]], [l.q[6], l.q[7]]] : [rot(l.x0, l.y0), rot(l.x1, l.y0), rot(l.x1, l.y1), rot(l.x0, l.y1)];
      const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), f = v => Math.round(Math.max(0, Math.min(1, v)) * 10000) / 10000;
      return { t: l.t, c: l.c, x0: f(Math.min(...xs) / W), y0: f(Math.min(...ys) / H), x1: f(Math.max(...xs) / W), y1: f(Math.max(...ys) / H), q: ps.flatMap(([x, y]) => [f(x / W), f(y / H)]) };
    }).filter(l => l.t && /[\p{L}\p{N}]/u.test(l.t));
  }
  const letters = lines => lines.reduce((a, l) => a + (l.t.match(/\p{L}/gu) || []).length, 0);
  async function runTess(source, R, opt) {
    await start('tess', opt.stage);
    const E = engines.tess; E.touch();
    opt.stage && opt.stage('Распознаю (Tesseract)…');
    const p = await prepTess(source, R);
    if (opt.abort && opt.abort()) throw new Error('Распознавание остановлено.');
    const r = await E.call('recognize', { image: p.buf, psm: opt.kind === 'figure' ? 11 : 3, deskew: opt.kind !== 'figure' }, [p.buf], opt.progress);
    E.touch();
    return { lines: norm(r.lines, p.w, p.h, -r.angle), conf: Math.round(r.conf), engine: 'tess', angle: r.angle };
  }
  async function runPP(source, R, opt) {
    const go = async side => {
      await start('pp', opt.stage);
      const E = engines.pp; E.touch();
      opt.stage && opt.stage('Распознаю (PP-OCRv5)…');
      const p = prepPP(source, R);
      const job = E.call('recognize', { rgba: p.buf, w: p.w, h: p.h, side }, [p.buf], opt.progress), id = E.current;
      const watch = opt.abort ? setInterval(() => { if (opt.abort() && E.worker) E.worker.postMessage({ id, type: 'cancel' }); }, 150) : 0;
      try { const r = await job; return { lines: norm(r.lines, p.w, p.h, 0), conf: r.conf, engine: 'pp', angle: r.angle }; }
      finally { clearInterval(watch); E.touch(); }
    };
    const first = ppSide();
    try { return await go(first); }
    catch (e) {
      // не хватило памяти (или движок упал) на большом снимке — один повтор с детектором поменьше, в новом потоке
      if ((opt.abort && opt.abort()) || first <= 960 || /остановлено|Не найден файл/.test(e.message)) throw e;
      console.warn('ТОиР: PP-OCRv5, повтор на 960 px', e);
      dispose('pp'); const r = await go(960);
      try { localStorage.setItem(SIDE_KEY, '960'); } catch (x) {}
      return r;
    }
  }

  // source — canvas, ImageBitmap или картинка; opt: { kind: 'scan' | 'photo' | 'figure', engine: 'auto' | 'tess' | 'pp',
  //   switchOk — можно ли ради неуверенного чтения сменить движок прямо сейчас; region, stage, progress, abort }
  const broken = {};   // движок, который не запустился (нет файла, не хватило памяти): до перезагрузки страницы читает другой
  async function recognize(source, opt = {}) {
    const t0 = performance.now(), sup = supported();
    const R = opt.region || { x: 0, y: 0, w: source.width, h: source.height };
    let want = opt.engine && opt.engine !== 'auto' ? opt.engine : (opt.kind === 'scan' ? 'tess' : 'pp');
    if (want === 'pp' && (!sup.pp || broken.pp)) want = 'tess';
    if (want === 'tess' && broken.tess && sup.pp && !broken.pp) want = 'pp';
    let res;
    try { res = want === 'pp' ? await runPP(source, R, opt) : await runTess(source, R, opt); }
    catch (e) {
      // движок не запустился — страницу читает другой, а этот больше не пробуется
      const other = want === 'pp' ? 'tess' : 'pp';
      if ((opt.abort && opt.abort()) || /остановлено/.test(e.message) || engines[want] && engines[want].ready || broken[other] || (other === 'pp' && !sup.pp)) throw e;
      console.warn(`ТОиР: ${want} не запустился, читает ${other}`, e);
      broken[want] = String(e.message || e);
      res = other === 'pp' ? await runPP(source, R, opt) : await runTess(source, R, opt);
      res.fallback = broken[want];
    }
    // Авто: Tesseract прочитал скан неуверенно (страница повёрнута, фото, мелкий шрифт) — ещё PP-OCRv5, берётся лучшее
    if ((!opt.engine || opt.engine === 'auto') && res.engine === 'tess' && sup.pp && (res.conf < 60 || letters(res.lines) < 20)) {
      if (opt.switchOk === false) res.weak = true;
      else {
        const alt = await runPP(source, R, opt);
        if (letters(alt.lines) * alt.conf > letters(res.lines) * res.conf * 1.1) res = alt;
      }
    }
    res.text = res.lines.map(l => l.t).join('\n');
    res.ms = Math.round(performance.now() - t0);
    return res;
  }
  window.PageOCR = { recognize, supported, dispose, warmUp: (name, stage) => start(name || (supported().pp ? 'pp' : 'tess'), stage), letterHeight, broken };
})();
