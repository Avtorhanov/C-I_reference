/* Стенд распознавания: «сканы» и «фото» страниц синтетической библиотеки и схема с подписями → js/ocr/ocr.js.
   Только для замеров (tools/ocr-stend/run.js), в приложение не входит. Все тексты — из tests/fixtures/sintetika.js,
   приборы в них вымышленные. Файл: tools/ocr-stend/stend.js. */
'use strict';
(() => {
  // ---------- страница документа ----------
  const MM = dpi => dpi / 25.4;
  function renderPage(text, { dpi = 300, font = 'Liberation Serif', pt = 11 } = {}) {
    const W = Math.round(210 * MM(dpi)), H = Math.round(297 * MM(dpi)), c = document.createElement('canvas');
    c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#111'; g.textBaseline = 'alphabetic';
    const left = 25 * MM(dpi), right = W - 15 * MM(dpi), size = pt / 72 * dpi, lh = size * 1.32; let y = 20 * MM(dpi) + size;
    const lines = [];
    for (const raw of String(text).split('\n')) {
      const l = raw.trim(); if (!l) { y += lh * 0.5; continue; }
      const h1 = /^\d+\s+[А-ЯЁA-Z]/.test(l) && l.length < 60, h2 = /^\d+\.\d+\s+[А-ЯЁA-Z]/.test(l) && l.length < 80, sub = /^【/.test(l);
      const fs = h1 ? size * 1.2 : size, bold = h1 || h2 || sub;
      g.font = `${bold ? 'bold ' : ''}${fs}px "${font}"`;
      if (h1) y += lh * 0.4;
      const words = l.split(/\s+/); let cur = '';
      const flush = () => { if (!cur) return; g.fillText(cur, left, y); lines.push(cur); y += (h1 ? lh * 1.2 : lh); cur = ''; };
      for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > right - left && cur) { flush(); cur = w; } else cur = t; }
      flush();
      if (y > H - 15 * MM(dpi)) break;
    }
    return { canvas: c, lines };
  }
  // «Скан» и «фото страницы»: наклон, размытие, шум, JPEG, перспектива, неравномерный свет
  function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  async function degrade(src, p) {
    let c = src;
    const R = rnd(p.seed || 1); Math.random = R;   // повторяемый шум
    if (p.persp) {   // перспектива: верх уже низа
      const W = c.width, H = c.height, o = document.createElement('canvas'); o.width = W; o.height = H;
      const sd = c.getContext('2d').getImageData(0, 0, W, H).data, og = o.getContext('2d'), od = og.createImageData(W, H), d = od.data;
      for (let y = 0; y < H; y++) {
        const t = y / H, k = 1 - p.persp * (1 - t), x0 = W * (1 - k) / 2;
        for (let x = 0; x < W; x++) {
          const sx = (x - x0) / k, i = (y * W + x) * 4;
          if (sx < 0 || sx >= W - 1) { d[i] = d[i + 1] = d[i + 2] = 200; d[i + 3] = 255; continue; }
          const xi = sx | 0, f = sx - xi, j = (y * W + xi) * 4;
          for (let q = 0; q < 3; q++) d[i + q] = sd[j + q] * (1 - f) + sd[j + 4 + q] * f; d[i + 3] = 255;
        }
      }
      og.putImageData(od, 0, 0); c = o;
    }
    if (p.rot || p.blur) {
      const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d');
      g.fillStyle = p.persp ? '#c8c8c8' : '#fff'; g.fillRect(0, 0, o.width, o.height);
      if (p.blur) g.filter = `blur(${p.blur}px)`;
      g.translate(o.width / 2, o.height / 2); g.rotate((p.rot || 0) * Math.PI / 180); g.drawImage(c, -c.width / 2, -c.height / 2); c = o;
    }
    if (p.light || p.noise) {
      const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), d = im.data, W = c.width, H = c.height;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, l = p.light ? 1 - p.light * (x / W * 0.6 + y / H * 0.4) : 1, n = p.noise ? gauss() * p.noise : 0;
        const tint = p.light ? [1, 0.97, 0.9] : [1, 1, 1];
        for (let q = 0; q < 3; q++) d[i + q] = Math.max(0, Math.min(255, d[i + q] * l * tint[q] + n));
      }
      g.putImageData(im, 0, 0);
    }
    if (p.maxSide && Math.max(c.width, c.height) > p.maxSide) {
      const s = p.maxSide / Math.max(c.width, c.height), o = document.createElement('canvas'); o.width = Math.round(c.width * s); o.height = Math.round(c.height * s);
      const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); c = o;
    }
    if (p.jpeg) {
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', p.jpeg)), bmp = await createImageBitmap(blob), o = document.createElement('canvas');
      o.width = bmp.width; o.height = bmp.height; o.getContext('2d').drawImage(bmp, 0, 0); c = o;
    }
    return c;
  }

  // Схема с подписями (как картинки в руководствах): блоки, провода, клеммы, подпись вдоль провода и вертикальная.
  function scheme() {
    const W = 1800, H = 1150, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.strokeStyle = '#222'; g.fillStyle = '#111'; g.lineWidth = 4;
    const box = (x, y, w, h, lines) => { g.strokeRect(x, y, w, h); g.font = '34px "Liberation Sans"'; lines.forEach((l, i) => g.fillText(l, x + 20, y + 50 + i * 44)); };
    box(80, 120, 420, 220, ['Источник питания', '24 В постоянного тока']);
    box(1250, 120, 460, 220, ['Датчик давления', 'двухпроводный']);
    box(700, 700, 420, 200, ['Сопротивление', 'нагрузки 250 Ом']);
    g.beginPath(); g.moveTo(500, 180); g.lineTo(1250, 180); g.moveTo(500, 300); g.lineTo(820, 300); g.lineTo(820, 700); g.moveTo(1000, 700); g.lineTo(1000, 300); g.lineTo(1250, 300); g.stroke();
    g.font = 'bold 40px "Liberation Sans"'; g.fillText('+', 520, 165); g.fillText('−', 520, 290); g.fillText('+', 1210, 165); g.fillText('−', 1210, 290);
    g.font = '30px "Liberation Sans"'; g.fillText('Линия связи 4–20 мА', 760, 165);
    g.save(); g.translate(790, 640); g.rotate(-Math.PI / 2); g.fillText('Измерение тока', 0, 0); g.restore();
    g.font = '28px "Liberation Sans"'; g.fillText('Рисунок 3 — Схема внешних электрических соединений', 330, 1060);
    const truth = 'Источник питания 24 В постоянного тока Датчик давления двухпроводный Сопротивление нагрузки 250 Ом + − + − Линия связи 4–20 мА Измерение тока Рисунок 3 — Схема внешних электрических соединений';
    return { canvas: c, lines: [truth] };
  }
  const shots = new Map(); let shotId = 0;
  const keep = c => { const id = ++shotId; shots.set(id, c); return id; };
  async function page(text, render, deg) {
    const { canvas, lines } = renderPage(text, render), c = await degrade(canvas, deg || {});
    return { id: keep(c), w: c.width, h: c.height, truth: lines.join('\n') };
  }
  async function schemeShot(deg) { const { canvas, lines } = scheme(), c = await degrade(canvas, deg || {}); return { id: keep(c), w: c.width, h: c.height, truth: lines.join('\n') }; }
  function jpeg(id, maxSide = 1400) {
    const c = shots.get(id), s = Math.min(1, maxSide / Math.max(c.width, c.height)), o = document.createElement('canvas'); o.width = Math.round(c.width * s); o.height = Math.round(c.height * s);
    o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/jpeg', 0.85);
  }
  // рамки строк поверх снимка — проверить, что подсветка ложится на свои строки
  function boxes(id, lines, maxSide = 1400) {
    const c = shots.get(id), s = Math.min(1, maxSide / Math.max(c.width, c.height)), o = document.createElement('canvas'); o.width = Math.round(c.width * s); o.height = Math.round(c.height * s);
    const g = o.getContext('2d'); g.drawImage(c, 0, 0, o.width, o.height); g.strokeStyle = 'rgba(220,40,40,.9)'; g.lineWidth = 2;
    for (const l of lines) g.strokeRect(l.x0 * o.width, l.y0 * o.height, (l.x1 - l.x0) * o.width, (l.y1 - l.y0) * o.height);
    return o.toDataURL('image/jpeg', 0.85);
  }
  async function run(id, opt) { const r = await window.PageOCR.recognize(shots.get(id), opt || {}); return r; }
  async function loadImage(url) { const bmp = await createImageBitmap(await (await fetch(url)).blob()), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0); return { id: keep(c), w: c.width, h: c.height }; }
  window.stend = { page, schemeShot, jpeg, boxes, run, loadImage, drop: id => shots.delete(id), warm: name => window.PageOCR.warmUp(name) };
})();
