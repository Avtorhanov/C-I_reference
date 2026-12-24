/* ТОиР-справочник — принцип работы в 2D поверх картинок из документа (без интерфейса и без зависимостей).
   Движок пустой: готовых схем, шаблонов приборов и чисел в нём нет, по тексту документа он ничего не достраивает.
   Картинка — страница документа как есть, движение поверх неё — по сцене, которую разметил пользователь.

   Сцена хранится в материале (служебное поле doc.princip), удаляется вместе с ним и уходит в пакет обмена:
   { v: 1, steps: [{ page, box: [x0, y0, x1, y1], text, marks: [{ t, c, pts: [[x, y], …], text }] }] }
     page  — страница документа (с 1); box — видимый вырез страницы; text — подпись шага;
     t     — flow (поток по линии), pulse (импульс туда и обратно), zone (мигающая область), label (подпись с точкой);
     c     — номер цвета из COLORS. Координаты — доли страницы (0…1), поэтому смена выреза разметку не сдвигает.
   Файл: js/princip.js. */
(function () {
  'use strict';
  const COLORS = ['#e5383b', '#1d6fe0', '#158a4c', '#d97a00'];
  const TYPES = { flow: 2, pulse: 2, zone: 3, label: 1 };        // вид пометки → сколько точек нужно не меньше
  const LIMIT = { steps: 40, marks: 60, pts: 80 };

  /* ---------- сцена: проверка и чистка (в том числе пришедшей из чужого пакета) ---------- */
  const num = v => typeof v === 'number' && isFinite(v) ? Math.min(1, Math.max(0, v)) : null;
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  function cleanBox(b) {
    const q = Array.isArray(b) && b.length === 4 ? b.map(num) : [null];
    return q.includes(null) || q[2] - q[0] < 0.02 || q[3] - q[1] < 0.02 ? [0, 0, 1, 1] : q;
  }
  function cleanMark(m) {
    if (!m || !Object.prototype.hasOwnProperty.call(TYPES, m.t) || !Array.isArray(m.pts)) return null;
    const pts = m.pts.slice(0, LIMIT.pts).map(p => Array.isArray(p) ? [num(p[0]), num(p[1])] : [null]).filter(p => !p.includes(null));
    if (pts.length < TYPES[m.t]) return null;
    const out = { t: m.t, c: COLORS[m.c] ? +m.c : 0, pts }; if (m.t === 'label') { out.text = str(m.text, 120); if (!out.text) return null; }
    return out;
  }
  function clean(s, pages) {
    if (!s || !Array.isArray(s.steps)) return null;
    const steps = s.steps.slice(0, LIMIT.steps).filter(x => x && Number.isInteger(x.page) && x.page >= 1 && (!pages || x.page <= pages))
      .map(x => ({ page: x.page, box: cleanBox(x.box), text: str(x.text, 1000), marks: (Array.isArray(x.marks) ? x.marks : []).slice(0, LIMIT.marks).map(cleanMark).filter(Boolean) }));
    return steps.length ? { v: 1, steps } : null;
  }

  /* ---------- какие страницы предложить: где в тексте речь о принципе и устройстве и есть рисунок ----------
     Только порядок в списке — картинку выбирает пользователь. */
  function candidates(doc, max = 6) {
    if (doc.kind === 'image') return [1];
    const fig = new Set((doc.ocrPlan || []).map(j => j.p)), out = [];
    (doc.pages || []).forEach((t, i) => {
      const x = ((t || '') + '\n' + ((doc.ocr || [])[i] || '')).toLowerCase();
      if ((x.match(/\.{5,}|(?:\. ){5,}/g) || []).length > 3) return;          // оглавление
      const pr = /принцип\S*\s+(?:действ|работ|измерен)|(?:operating|measuring|measurement) principle|principle of operation|theory of operation/.test(x);
      const us = /устройство и работа|устройство прибора|конструкция|functional diagram|функциональная схема|структурная схема/.test(x);
      const cap = /(?:^|\n)\s*(?:рис\.|рисунок|figure|fig\.)\s*\d/.test(x) || fig.has(i);
      const w = (pr ? 5 : 0) + (us ? 2 : 0) + (cap ? 2 : 0);
      if (w >= 4) out.push([i + 1, w]);
    });
    return out.sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, max).map(x => x[0]);
  }

  /* ---------- рисование ---------- */
  // точка ломаной на расстоянии d от начала
  function along(P, len, d) {
    for (let i = 1; i < P.length; i++) {
      if (d <= len[i] || i === P.length - 1) { const L = len[i] || 1, k = Math.min(1, d / L); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k]; }
      d -= len[i];
    }
    return P[0];
  }
  function line(g, P, close) { g.beginPath(); P.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (close) g.closePath(); }
  function drawMark(g, m, xy, u, t, W, H) {
    const P = m.pts.map(xy), col = COLORS[m.c] || COLORS[0], len = P.map((p, i) => i ? Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0), all = len.reduce((a, b) => a + b, 0);
    g.save(); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = g.fillStyle = col;
    if (m.t === 'zone') {
      line(g, P, true); g.globalAlpha = 0.18 + 0.16 * Math.sin(t * 3.2); g.fill(); g.globalAlpha = 0.95; g.lineWidth = 2 * u; g.stroke();
    } else if (m.t === 'label') {
      const [x, y] = P[0], fs = 13 * u, pad = 6 * u; g.font = `700 ${fs}px "IBM Plex Sans",system-ui,sans-serif`;
      let s = m.text; const maxW = W - 4 * pad; while (s.length > 2 && g.measureText(s).width > maxW) s = s.replace(/…$/, '').slice(0, -1) + '…';
      const w = g.measureText(s).width + 2 * pad, h = fs + 1.4 * pad, bx = Math.min(W - w - 2, Math.max(2, x + 12 * u)), by = y - h - 10 * u < 2 ? Math.min(H - h - 2, y + 10 * u) : y - h - 10 * u;
      g.lineWidth = 1.6 * u; g.beginPath(); g.moveTo(x, y); g.lineTo(Math.min(Math.max(x, bx), bx + w), by + h / 2); g.stroke();
      g.beginPath(); g.arc(x, y, 4 * u, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.fillRect(bx, by, w, h); g.strokeRect(bx, by, w, h);
      g.fillStyle = '#10202f'; g.textBaseline = 'middle'; g.fillText(s, bx + pad, by + h / 2 + 0.5 * u);
    } else if (all > 0) {
      line(g, P); g.globalAlpha = 0.35; g.lineWidth = (m.t === 'flow' ? 7 : 3) * u; g.stroke(); g.globalAlpha = 1;
      if (m.t === 'flow') {
        const gap = Math.max(18 * u, all / 60);
        for (let d = (t * 60 * u) % gap; d < all; d += gap) { const [x, y] = along(P, len, d); g.beginPath(); g.arc(x, y, 3.6 * u, 0, 7); g.fill(); }
        const a = along(P, len, Math.max(0, all - 6 * u)), e = P[P.length - 1], an = Math.atan2(e[1] - a[1], e[0] - a[0]);   // стрелка на конце
        g.translate(e[0], e[1]); g.rotate(an); g.beginPath(); g.moveTo(9 * u, 0); g.lineTo(-5 * u, -7 * u); g.lineTo(-5 * u, 7 * u); g.closePath(); g.fill();
      } else {
        const T = Math.max(0.9, all / (170 * u)), k = (t / T) % 2, [x, y] = along(P, len, all * (k < 1 ? k : 2 - k));
        g.beginPath(); g.arc(x, y, 5 * u, 0, 7); g.fill();
        for (let i = 1; i < 4; i++) { g.globalAlpha = 0.6 / i; g.lineWidth = 2 * u; g.beginPath(); g.arc(x, y, (5 + 5 * i) * u, 0, 7); g.stroke(); }
      }
    }
    g.restore();
  }
  /* кадр шага: src — холст страницы целиком, cv — куда рисовать, t — время в секундах,
     draft — недорисованная пометка { t, c, pts } (точки видны), u — толщина в точках холста */
  function draw(cv, src, step, t, draft) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, b = step.box, u = W / 390;
    const xy = p => [(p[0] - b[0]) / (b[2] - b[0]) * W, (p[1] - b[1]) / (b[3] - b[1]) * H];
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.drawImage(src, b[0] * src.width, b[1] * src.height, (b[2] - b[0]) * src.width, (b[3] - b[1]) * src.height, 0, 0, W, H);
    const order = { zone: 0, flow: 1, pulse: 2, label: 3 };
    [...step.marks].sort((a, c) => order[a.t] - order[c.t]).forEach(m => drawMark(g, m, xy, u, t, W, H));
    if (draft && draft.pts.length) {
      const P = draft.pts.map(xy); g.save(); g.strokeStyle = g.fillStyle = COLORS[draft.c] || COLORS[0]; g.lineWidth = 2 * u; g.setLineDash([6 * u, 5 * u]); line(g, P); g.stroke(); g.setLineDash([]);
      P.forEach(p => { g.beginPath(); g.arc(p[0], p[1], 5 * u, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.stroke(); }); g.restore();
    }
  }
  const api = { COLORS, TYPES, LIMIT, clean, cleanBox, candidates, draw };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.Princip = api;
})();
