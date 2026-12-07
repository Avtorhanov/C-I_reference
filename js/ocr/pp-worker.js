/* ТОиР-справочник · распознавание страниц документов и фото: нейросеть PP-OCRv5 (фоновый поток).
   Взят из Tag list (js/ocr-pp/worker.js, v128): детектор PP-OCRv5_mobile_det находит каждую строку текста
   повёрнутым прямоугольником, распознаватель eslav_PP-OCRv5_mobile_rec (русский, латиница, цифры) читает её
   выровненной — наклон, поворот на 90°/180°, перспектива и подписи на схемах не мешают.
   Что своё для справочника:
   - нет голосования по тегам бирок (оно нужно только Tag list);
   - строки собираются в порядке чтения страницы: колонки по очереди, таблица — строками (layout ниже);
   - в ответе у каждой строки рамка на снимке — по ней подсвечивается найденное.
   Модели считает ONNX Runtime Web 1.18.0 (WebAssembly + SIMD, один поток). Файлы передаёт основной поток
   (js/ocr/ocr.js), поток сам ничего не скачивает.
   Файл: js/ocr/pp-worker.js. */
'use strict';
let ORT = null, detS = null, recS = null, chars = null, cancelled = 0;

// thresh, boxThresh, unclip — как в конфигурации PP-OCRv5_mobile_det (PaddleOCR): 0.3 / 0.6 / 1.5.
// side — большая сторона снимка для детектора; drop — строки с уверенностью ниже отбрасываются.
const CFG = { side: 1280, thresh: 0.3, boxThresh: 0.6, unclip: 1.5, minSide: 3, drop: 0.5, recH: 48, recW: 320, recMaxW: 2400, maxTiles: 6, smallText: 15 };

const post = m => self.postMessage(m);
const tick = () => new Promise(r => setTimeout(r, 0));   // пропустить сообщение «стоп» между строками
const r32 = v => Math.max(32, Math.round(v / 32) * 32);
const STOPPED = 'Распознавание остановлено.';

async function init({ ortUrl, wasm, det, rec, dict }) {
  // Файл WebAssembly отдаётся из памяти: движок запрашивает его через fetch, а запросы фоновых потоков
  // в APK не всегда доходят до «локального сервера» приложения.
  const realFetch = self.fetch;
  self.fetch = (u, o) => /ort-wasm-simd\.wasm(\?|$)/.test(String((u && u.url) || u))
    ? Promise.resolve(new Response(wasm, { status: 200, headers: { 'Content-Type': 'application/wasm' } }))
    : realFetch(u, o);
  importScripts(ortUrl);
  ORT = self.ort;
  ORT.env.logLevel = 'error';
  ORT.env.wasm.numThreads = 1;     // без SharedArrayBuffer: GitHub Pages не отдаёт заголовки изоляции
  ORT.env.wasm.simd = true;
  ORT.env.wasm.proxy = false;
  ORT.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': 'https://toir.invalid/ort-wasm-simd.wasm' };
  const opt = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  detS = await ORT.InferenceSession.create(new Uint8Array(det), opt);
  recS = await ORT.InferenceSession.create(new Uint8Array(rec), opt);
  self.fetch = realFetch;
  const list = String(dict || '').replace(/\r/g, '').split('\n');
  if (list.length && list[list.length - 1] === '') list.pop();
  chars = [''].concat(list, [' ']);   // 0 — «пусто» (CTC), последний — пробел
  return { ok: true, chars: chars.length };
}

// ------------------------------------------------------------------ снимок
// Целочисленное уменьшение k×k усреднением (для больших снимков — без ряби на мелком тексте).
function shrink(img, k) {
  const w = Math.floor(img.w / k), h = Math.floor(img.h / k), s = img.d, d = new Uint8ClampedArray(w * h * 4), kk = k * k;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < k; j++) { let i = ((y * k + j) * img.w + x * k) * 4; for (let q = 0; q < k; q++, i += 4) { r += s[i]; g += s[i + 1]; b += s[i + 2]; } }
    const o = (y * w + x) * 4; d[o] = r / kk; d[o + 1] = g / kk; d[o + 2] = b / kk; d[o + 3] = 255;
  }
  return { d, w, h };
}
function level(img, k) {
  if (k <= 1) return img;
  img.pyr = img.pyr || {};
  return img.pyr[k] || (img.pyr[k] = shrink(img, k));
}

// Участок снимка (rx, ry, rw, rh) → вход детектора dw×dh: каналы B, G, R, нормировка как в PaddleOCR.
function detTensor(img, rx, ry, rw, rh, dw, dh) {
  const f = Math.max(rw / dw, rh / dh), k = f >= 2 ? Math.floor(f) : 1, s = level(img, k), d = s.d, W = s.w, H = s.h;
  const out = new Float32Array(3 * dw * dh), plane = dw * dh, sx = rw / dw / k, sy = rh / dh / k, ox = rx / k, oy = ry / k;
  for (let y = 0; y < dh; y++) {
    let fy = (y + 0.5) * sy - 0.5 + oy; if (fy < 0) fy = 0; else if (fy > H - 1) fy = H - 1;
    const y0 = Math.floor(fy), y1 = Math.min(H - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < dw; x++) {
      let fx = (x + 0.5) * sx - 0.5 + ox; if (fx < 0) fx = 0; else if (fx > W - 1) fx = W - 1;
      const x0 = Math.floor(fx), x1 = Math.min(W - 1, x0 + 1), wx = fx - x0;
      const a = (y0 * W + x0) * 4, b = (y0 * W + x1) * 4, c = (y1 * W + x0) * 4, e = (y1 * W + x1) * 4;
      const w00 = (1 - wx) * (1 - wy), w01 = wx * (1 - wy), w10 = (1 - wx) * wy, w11 = wx * wy, i = y * dw + x;
      out[i] = ((d[a + 2] * w00 + d[b + 2] * w01 + d[c + 2] * w10 + d[e + 2] * w11) / 255 - 0.485) / 0.229;
      out[plane + i] = ((d[a + 1] * w00 + d[b + 1] * w01 + d[c + 1] * w10 + d[e + 1] * w11) / 255 - 0.456) / 0.224;
      out[2 * plane + i] = ((d[a] * w00 + d[b] * w01 + d[c] * w10 + d[e] * w11) / 255 - 0.406) / 0.225;
    }
  }
  return out;
}

// ------------------------------------------------------------------ детектор: карта вероятности → рамки строк
// Как DBPostProcess в PaddleOCR: порог → связные области → наименьший по площади прямоугольник области →
// средняя вероятность внутри него → расширение (unclip). Прямоугольник — центр, направление стороны w, размеры.
function hull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  lo.pop(); up.pop();
  return lo.concat(up);
}
function minRect(h) {
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const p = h[i], q = h[(i + 1) % h.length]; let ex = q[0] - p[0], ey = q[1] - p[1]; const L = Math.hypot(ex, ey); if (L < 1e-6) continue;
    ex /= L; ey /= L;
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const t of h) { const u = t[0] * ex + t[1] * ey, v = -t[0] * ey + t[1] * ex; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) { const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2; best = { area, cx: uc * ex - vc * ey, cy: uc * ey + vc * ex, ux: ex, uy: ey, w: u1 - u0, h: v1 - v0 }; }
  }
  return best;
}
function dbBoxes(p, W, H) {
  const n = W * H, seen = new Uint8Array(n), stack = new Int32Array(n), rowId = new Int32Array(H), mn = new Int32Array(H), mx = new Int32Array(H), out = [];
  let id = 0;
  for (let s = 0; s < n; s++) {
    if (seen[s] || !(p[s] > CFG.thresh)) continue;
    id++; let sp = 0, y0 = H, y1 = -1; stack[sp++] = s; seen[s] = 1;
    while (sp) {
      const j = stack[--sp], x = j % W, y = (j - x) / W;
      if (rowId[y] !== id) { rowId[y] = id; mn[y] = mx[y] = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } else { if (x < mn[y]) mn[y] = x; if (x > mx[y]) mx[y] = x; }
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= W || (!dx && !dy)) continue;
          const k = yy * W + xx; if (!seen[k] && p[k] > CFG.thresh) { seen[k] = 1; stack[sp++] = k; }
        }
      }
    }
    if (y1 - y0 < 1) continue;
    const pts = [];
    for (let y = y0; y <= y1; y++) { pts.push([mn[y], y]); if (mx[y] !== mn[y]) pts.push([mx[y], y]); }
    if (pts.length < 3) continue;
    const r = minRect(hull(pts));
    if (!r || Math.min(r.w, r.h) < CFG.minSide) continue;
    // Средняя вероятность внутри прямоугольника.
    const hw = r.w / 2 + 0.5, hh = r.h / 2 + 0.5, ex = Math.abs(r.ux) * hw + Math.abs(r.uy) * hh, ey = Math.abs(r.uy) * hw + Math.abs(r.ux) * hh;
    const bx0 = Math.max(0, Math.floor(r.cx - ex)), bx1 = Math.min(W - 1, Math.ceil(r.cx + ex)), by0 = Math.max(0, Math.floor(r.cy - ey)), by1 = Math.min(H - 1, Math.ceil(r.cy + ey));
    let sum = 0, cnt = 0;
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
      const dx = x - r.cx, dy = y - r.cy;
      if (Math.abs(dx * r.ux + dy * r.uy) <= hw && Math.abs(-dx * r.uy + dy * r.ux) <= hh) { sum += p[y * W + x]; cnt++; }
    }
    const score = cnt ? sum / cnt : 0;
    if (score < CFG.boxThresh) continue;
    const d = r.w * r.h * CFG.unclip / (2 * (r.w + r.h)), w = r.w + 2 * d, h = r.h + 2 * d;
    if (Math.min(w, h) < CFG.minSide + 2) continue;
    out.push({ cx: r.cx, cy: r.cy, ux: r.ux, uy: r.uy, w, h, score });
    if (out.length >= 1000) break;
  }
  return out;
}
// Длинная сторона — вдоль строки; направление чтения: слева направо, у вертикальной строки — сверху вниз
// (сторона «вверх ногами» выбирается позже — чтением).
function orient(b) {
  let { ux, uy, w, h } = b;
  const swap = () => { const t = w; w = h; h = t; const a = ux; ux = -uy; uy = a; };
  if (h > w * 1.5) swap();
  else if (w < h * 1.5 && Math.abs(uy) > Math.abs(ux)) swap();
  if (Math.abs(ux) >= Math.abs(uy) ? ux < 0 : uy < 0) { ux = -ux; uy = -uy; }
  return { cx: b.cx, cy: b.cy, ux, uy, w, h, score: b.score };
}
async function detect(img, rx, ry, rw, rh, scale) {
  const dw = r32(rw * scale), dh = r32(rh * scale), x = detTensor(img, rx, ry, rw, rh, dw, dh);
  const res = await detS.run({ [detS.inputNames[0]]: new ORT.Tensor('float32', x, [1, 3, dh, dw]) });
  const p = res[detS.outputNames[0]].data, kx = rw / dw, ky = rh / dh;
  return dbBoxes(p, dw, dh).map(b => {
    const ax = b.ux * kx, ay = b.uy * ky, la = Math.hypot(ax, ay) || 1, lb = Math.hypot(b.uy * kx, b.ux * ky) || 1;
    return orient({ cx: rx + (b.cx + 0.5) * kx - 0.5, cy: ry + (b.cy + 0.5) * ky - 0.5, ux: ax / la, uy: ay / la, w: b.w * la, h: b.h * lb, score: b.score });
  });
}

// ------------------------------------------------------------------ распознаватель
// Строка вырезается из исходного снимка вдоль своего прямоугольника: высота 48, ширина — по пропорции.
function lineTensor(img, b, flip) {
  let ux = b.ux, uy = b.uy; if (flip) { ux = -ux; uy = -uy; }
  const vx = -uy, vy = ux, H = CFG.recH, ow = Math.min(CFG.recMaxW, Math.max(8, Math.ceil(H * b.w / b.h))), W = Math.max(CFG.recW, ow);
  const t = new Float32Array(3 * H * W), plane = H * W, d = img.d, iw = img.w, ih = img.h;
  const f = b.h / H, n = f <= 1.25 ? 1 : Math.min(4, Math.ceil(f)), nn = n * n;
  for (let j = 0; j < H; j++) for (let i = 0; i < ow; i++) {
    let r = 0, g = 0, bl = 0;
    for (let c = 0; c < n; c++) for (let a = 0; a < n; a++) {
      const du = ((i + (a + 0.5) / n) / ow - 0.5) * b.w, dv = ((j + (c + 0.5) / n) / H - 0.5) * b.h;
      let fx = b.cx + ux * du + vx * dv, fy = b.cy + uy * du + vy * dv;
      if (fx < 0) fx = 0; else if (fx > iw - 1) fx = iw - 1; if (fy < 0) fy = 0; else if (fy > ih - 1) fy = ih - 1;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(iw - 1, x0 + 1), y1 = Math.min(ih - 1, y0 + 1), wx = fx - x0, wy = fy - y0;
      const p = (y0 * iw + x0) * 4, q = (y0 * iw + x1) * 4, s = (y1 * iw + x0) * 4, e = (y1 * iw + x1) * 4;
      const w00 = (1 - wx) * (1 - wy), w01 = wx * (1 - wy), w10 = (1 - wx) * wy, w11 = wx * wy;
      r += d[p] * w00 + d[q] * w01 + d[s] * w10 + d[e] * w11;
      g += d[p + 1] * w00 + d[q + 1] * w01 + d[s + 1] * w10 + d[e + 1] * w11;
      bl += d[p + 2] * w00 + d[q + 2] * w01 + d[s + 2] * w10 + d[e + 2] * w11;
    }
    const k = j * W + i;
    t[k] = bl / nn / 127.5 - 1; t[plane + k] = g / nn / 127.5 - 1; t[2 * plane + k] = r / nn / 127.5 - 1;
  }
  return { t, W };
}
async function readLine(img, b, flip) {
  const { t, W } = lineTensor(img, b, flip);
  const res = await recS.run({ [recS.inputNames[0]]: new ORT.Tensor('float32', t, [1, 3, CFG.recH, W]) });
  const o = res[recS.outputNames[0]], T = o.dims[1], C = o.dims[2], p = o.data;
  if (C !== chars.length) throw new Error('Словарь не подходит к модели распознавания');
  let text = '', sum = 0, cnt = 0, last = 0;
  for (let i = 0; i < T; i++) {
    let k = 0, m = p[i * C];
    for (let c = 1; c < C; c++) { const v = p[i * C + c]; if (v > m) { m = v; k = c; } }
    if (k && k !== last) { text += chars[k]; sum += m; cnt++; }
    last = k;
  }
  return { text: text.trim(), conf: cnt ? sum / cnt : 0 };
}
// Вес чтения при выборе стороны: уверенность важнее длины — перевёрнутая строка читается «уверенным мусором» редко.
const weight = r => r.conf * r.conf * Math.min(16, r.text.replace(/\s/g, '').length);

async function readAll(img, lines, id, progress) {
  // Горизонтальные и вертикальные строки — отдельно: у каждой группы своя сторона «вверх ногами».
  const groups = [[], []];
  for (const b of lines) groups[Math.abs(b.ux) >= Math.abs(b.uy) ? 0 : 1].push(b);
  let done = 0;
  const step = async () => { done++; progress(done / Math.max(1, lines.length)); if (done % 6 === 0) { await tick(); if (cancelled >= id) throw new Error(STOPPED); } };
  for (const g of groups) {
    if (!g.length) continue;
    // Сторона — по трём самым длинным строкам: читаются как есть и перевёрнутыми.
    const long = g.filter(b => b.w >= b.h * 2), probe = (long.length ? long : g).slice().sort((p, q) => q.w * q.h - p.w * p.h).slice(0, 3);
    let sn = 0, sf = 0;
    for (const b of probe) { b.n = await readLine(img, b, false); b.f = await readLine(img, b, true); sn += weight(b.n); sf += weight(b.f); }
    const flip = sf > sn * 1.15;
    for (const b of g) {
      const r = (flip ? b.f : b.n) || await readLine(img, b, flip);
      b.text = r.text; b.conf = r.conf; b.flip = flip; delete b.n; delete b.f;
      await step();
    }
  }
}


// ------------------------------------------------------------------ порядок чтения страницы
// Строки → блоки рекурсивным разрезом по пустым полосам (XY-cut): сначала колонки (вертикальный просвет во всю
// высоту участка), затем сверху вниз. Таблица колонками не режется: если строки справа стоят на одной высоте
// со строками слева, а сами строки короче своей колонки — это ячейки таблицы, и они читаются рядами.
function median(a) { if (!a.length) return 0; const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; }
function rowsOf(items) {
  const rows = [];
  for (const b of items.slice().sort((p, q) => p.tv - q.tv)) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(b.tv - row.tv) <= Math.min(b.hh, row.hh) * 0.5) { row.items.push(b); row.tv = (row.tv * (row.items.length - 1) + b.tv) / row.items.length; row.hh = Math.min(row.hh, b.hh); }
    else rows.push({ tv: b.tv, hh: b.hh, items: [b] });
  }
  return rows.map(r => r.items.sort((p, q) => p.u0 - q.u0));
}
function xycut(items, out, depth) {
  if (items.length <= 1 || depth > 60) { if (items.length) out.push(...rowsOf(items)); return; }
  const medH = median(items.map(b => b.hh));
  // вертикальный просвет: проекция на ось строки
  const byU = items.slice().sort((p, q) => p.u0 - q.u0);
  let best = null, reach = byU[0].u1;
  for (let i = 1; i < byU.length; i++) {
    const gap = byU[i].u0 - reach;
    if (gap > 0 && (!best || gap > best.gap)) best = { gap, at: (reach + byU[i].u0) / 2 };
    reach = Math.max(reach, byU[i].u1);
  }
  if (best && best.gap >= Math.max(1.2 * medH, 8)) {
    const L = items.filter(b => b.u1 <= best.at), R = items.filter(b => b.u0 >= best.at);
    const ext = s => Math.max(...s.map(b => b.u1)) - Math.min(...s.map(b => b.u0));
    const fill = s => median(s.map(b => (b.u1 - b.u0))) / Math.max(1, ext(s));
    const aligned = R.filter(r => L.some(l => Math.abs(l.tv - r.tv) < 0.4 * medH)).length / Math.max(1, R.length);
    const table = aligned >= 0.6 && (fill(L) < 0.8 || fill(R) < 0.8);
    if (!table && L.length && R.length) { xycut(L, out, depth + 1); xycut(R, out, depth + 1); return; }
  }
  // горизонтальный просвет (по «ядру» строки — рамки соседних строк после расширения могут касаться)
  const byV = items.slice().sort((p, q) => p.v0 - q.v0);
  let cutAt = null, gapMax = 0; reach = byV[0].v1;
  for (let i = 1; i < byV.length; i++) {
    const gap = byV[i].v0 - reach;
    if (gap > gapMax) { gapMax = gap; cutAt = (reach + byV[i].v0) / 2; }
    reach = Math.max(reach, byV[i].v1);
  }
  if (cutAt !== null) { xycut(items.filter(b => b.v1 <= cutAt), out, depth + 1); xycut(items.filter(b => b.v0 >= cutAt), out, depth + 1); return; }
  out.push(...rowsOf(items));
}
function layout(lines) {
  const ok = lines.filter(b => b.text && b.conf >= CFG.drop);
  if (!ok.length) return { rows: [], angle: 0 };
  let sx = 0, sy = 0;
  for (const b of ok) { const s = (b.flip ? -1 : 1) * b.w; sx += b.ux * s; sy += b.uy * s; }
  const L = Math.hypot(sx, sy) || 1, ex = sx / L, ey = sy / L;
  for (const b of ok) {
    let ux = b.ux, uy = b.uy; if (b.flip) { ux = -ux; uy = -uy; }
    const vx = -uy, vy = ux, cs = [];
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) cs.push([b.cx + ux * a * b.w / 2 + vx * c * b.h / 2, b.cy + uy * a * b.w / 2 + vy * c * b.h / 2]);
    const us = cs.map(p => p[0] * ex + p[1] * ey), vs = cs.map(p => -p[0] * ey + p[1] * ex);
    b.u0 = Math.min(...us); b.u1 = Math.max(...us); b.tv = (Math.min(...vs) + Math.max(...vs)) / 2;
    b.hh = Math.max(...vs) - Math.min(...vs);
    b.v0 = b.tv - b.hh * 0.3; b.v1 = b.tv + b.hh * 0.3;
    b.x0 = Math.min(...cs.map(p => p[0])); b.x1 = Math.max(...cs.map(p => p[0])); b.y0 = Math.min(...cs.map(p => p[1])); b.y1 = Math.max(...cs.map(p => p[1]));
    b.cs = cs;
  }
  const rows = []; xycut(ok, rows, 0);
  return { rows, angle: Math.round(Math.atan2(ey, ex) * 180 / Math.PI), ex, ey };
}

async function recognize({ rgba, w, h, side }, id) {
  const img = { d: new Uint8ClampedArray(rgba), w, h }, t0 = Date.now(), big = Math.max(w, h), SIDE = side > 0 ? side : CFG.side;
  const progress = v => post({ type: 'progress', id, value: Math.max(0, Math.min(1, v)) });
  // Первый проход: весь снимок, большая сторона — до 1280 px (маленький участок увеличивается).
  const s1 = big > SIDE ? SIDE / big : (big < 640 ? Math.min(3, 640 / big) : 1);
  let lines = await detect(img, 0, 0, w, h, s1), passes = 1;
  progress(0.15); await tick();
  if (cancelled >= id) throw new Error(STOPPED);
  // Второй проход — мелкий текст (плотная страница, перечень): полосами во всю ширину, в масштабе,
  // где ширина укладывается в 1280 px. Строка из перекрытия полос берётся один раз — по центру.
  let s2 = Math.min(1, SIDE / w);
  if (s2 >= s1 * 1.25) {
    const hs = lines.map(b => b.h * s1).sort((a, b) => a - b), med = hs.length ? hs[hs.length >> 1] : 0;
    if (!lines.length || med < CFG.smallText) {
      const ov = 120 / s2; let tileH = SIDE / s2, n = Math.max(1, Math.ceil((h - ov) / (tileH - ov)));
      if (n > CFG.maxTiles) { n = CFG.maxTiles; tileH = (h + (n - 1) * ov) / n; s2 = SIDE / tileH; }
      const all = [];
      for (let i = 0; i < n; i++) {
        const y0 = Math.round(i * (tileH - ov)), hh = Math.min(Math.round(tileH), h - y0), top = i ? y0 + ov / 2 : 0, bottom = i === n - 1 ? h : y0 + hh - ov / 2;
        for (const b of await detect(img, 0, y0, w, hh, s2)) if (b.cy >= top && b.cy < bottom) all.push(b);
        progress(0.15 + 0.15 * (i + 1) / n); await tick();
        if (cancelled >= id) throw new Error(STOPPED);
      }
      if (all.length >= lines.length) { lines = all; passes = 2; }
    }
  }
  const base = passes === 2 ? 0.3 : 0.15;
  await readAll(img, lines, id, v => progress(base + (1 - base) * v * 0.97));
  progress(1);
  const { rows, angle, ex, ey } = layout(lines);
  const out = rows.map(row => {
    let t = '', right = null, cs = 0, cw = 0;
    for (const b of row) { if (right !== null) t += (b.u0 - right > b.hh * 1.2) ? '  ' : ' '; t += b.text; right = b.u1; cs += b.conf * b.text.length; cw += b.text.length; }
    // четырёхугольник строки на снимке (строка на фото идёт под углом): у одной рамки — её углы, у ряда — общий по направлению чтения
    let q;
    if (row.length === 1) q = row[0].cs.flat().map(Math.round);
    else {
      const u0 = Math.min(...row.map(b => b.u0)), u1 = Math.max(...row.map(b => b.u1)), v0 = Math.min(...row.map(b => b.tv - b.hh / 2)), v1 = Math.max(...row.map(b => b.tv + b.hh / 2));
      q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].flatMap(([u, v]) => [Math.round(u * ex - v * ey), Math.round(u * ey + v * ex)]);
    }
    return { t, c: Math.round(100 * cs / Math.max(1, cw)), x0: Math.round(Math.min(...row.map(b => b.x0))), y0: Math.round(Math.min(...row.map(b => b.y0))), x1: Math.round(Math.max(...row.map(b => b.x1))), y1: Math.round(Math.max(...row.map(b => b.y1))), q };
  });
  let cs = 0, cw = 0; for (const l of out) { cs += l.c * l.t.length; cw += l.t.length; }
  return { lines: out, conf: Math.round(cs / Math.max(1, cw)), angle, ms: Date.now() - t0, boxes: lines.length, passes };
}

// Задания выполняются строго по очереди: после «Стоп» новое чтение может прийти раньше, чем остановится прежнее,
// а модель считает только один снимок за раз. «Стоп» (cancel) очереди не ждёт.
let queue = Promise.resolve();
self.onmessage = (e) => {
  const { id, type, payload } = e.data || {};
  if (type === 'cancel') { cancelled = Math.max(cancelled, id | 0); return; }
  queue = queue.then(async () => {
    try {
      let result;
      if (type === 'init') result = await init(payload);
      else if (type === 'recognize') result = await recognize(payload, id);
      else throw new Error('Неизвестная команда');
      post({ id, ok: true, result });
    } catch (err) {
      post({ id, ok: false, error: String((err && err.message) || err) });
    }
  });
};
