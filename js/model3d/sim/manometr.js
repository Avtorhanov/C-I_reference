/* Показывающий манометр (шаблон shablony/manometr.json): кинематика деталей, расчёт и вкладка «Работа».
 *  - KIN(s) — общая для деталей манометра геометрия механизма в осях корпуса (мм, s = D / 100): трубка Бурдона и её
 *    разгибание, сильфон, трибко-секторный механизм, стрелка. Генераторы деталей (js/model3d/detali/trubka-burdona.js,
 *    silfon.js, peredatochnyj-mekhanizm.js, cifferblat-strelka.js) берут числа отсюда, поэтому тяга, сектор, трибка
 *    и стрелка на модели сходятся при любом давлении. Форма и размеры — типовые, не из документа.
 *  - manoSim — давление → деформация чувствительного элемента → поворот сектора и трибки → угол стрелки (270° на шкалу).
 *    Упругий элемент — линейный (закон Гука), передаточное число механизма — постоянное. Класс точности, цена деления,
 *    пределы шкалы — из документа, если найдены (js/model3d/analiz.js), иначе «не проверено».
 *  - createWork — тот же интерфейс, что js/model3d/sim/paneli.js: { st, step, render, view, readout, lcd }.
 * Без DOM на верхнем уровне: файл грузится и в node (tests/model3d.mjs, генераторы деталей). */

export const fmt = (v, d = 0) => (v === undefined || v === null || !isFinite(v)) ? '—' : Number(v).toFixed(d).replace('.', ',').replace(/^-0(,0+)?$/, '0$1');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const D2R = Math.PI / 180;

/* ---------- кинематика (оси корпуса: ось циферблата — z, к стеклу +z; 0 — наружная сторона задней стенки) ---------- */
export function KIN(s = 1) {
  const k = {
    s,
    wall: 3 * s,                                  // толщина задней стенки
    sock: { x0: -13 * s, x1: 13 * s, y0: -41 * s, y1: -23 * s, z0: 3 * s, z1: 17 * s },   // держатель (колодка)
    zt: 10 * s,                                   // плоскость трубки
    Rt: 34 * s, a0: -110, phi: 270, az: 5 * s, ar: 1.7 * s,   // трубка: радиус, начало, угол дуги, полуоси сечения
    dmax: 8,                                      // уменьшение угла дуги на всю шкалу, град (на модели увеличено)
    Ps: [0, -16.2 * s], Rs: 14 * s, rp: 2.2 * s,  // ось сектора, радиус зубьев сектора, радиус трибки
    aL: -20, Lr: 10 * s, zL: 21.5 * s,            // хвостовик сектора: угол, длина, плоскость
    zPl: [18 * s, 19 * s, 25 * s, 26 * s],        // платы механизма: задняя и передняя
    zDial: 28 * s, Rd: 45 * s,                    // циферблат: задняя сторона, радиус
    th0: 225, sweep: 270,                         // стрелка в начале шкалы и угол шкалы, град
    // сильфон: ось x = bx, низ by0, верх by1; ход дна на всю шкалу (на модели увеличено)
    bx: 20 * s, by0: -35 * s, by1: -23 * s, br: 6.5 * s, btr: 4 * s, stem: 8 * s
  };
  k.L = k.Rt * k.phi * D2R;                       // длина оси трубки
  k.G = k.Rs / k.rp;                              // передаточное число сектор → трибка
  // точка оси трубки на длине u (0…L) при деформации e (доля шкалы): дуга постоянной кривизны с тем же началом и
  // той же касательной в начале; давление уменьшает угол дуги (трубка разгибается), разрежение — увеличивает
  k.tube = (u, e) => {
    const a0 = k.a0 * D2R, ph = (k.phi - k.dmax * e) * D2R, R = k.L / ph;
    const S = [k.Rt * Math.cos(a0), k.Rt * Math.sin(a0)], C = [S[0] - R * Math.cos(a0), S[1] - R * Math.sin(a0)];
    const th = a0 - u / R;   // по часовой стрелке
    return { p: [C[0] + R * Math.cos(th), C[1] + R * Math.sin(th)], n: [Math.cos(th), Math.sin(th)], t: [Math.sin(th), -Math.cos(th)] };
  };
  // точка шарнира тяги на наконечнике (z — над плоскостью трубки)
  k.tipPin = e => { const q = k.tube(k.L, e); return [q.p[0] + q.t[0] * 3 * s, q.p[1] + q.t[1] * 3 * s, k.zt + 3.5 * s]; };
  // поворот сектора (против часовой) и трибки со стрелкой (по часовой) по доле шкалы f, град
  k.sectorDeg = f => k.sweep * f / k.G;
  k.needleDeg = f => -k.sweep * f;
  // конец хвостовика сектора (шарнир тяги)
  k.lever = f => { const a = (k.aL + k.sectorDeg(f)) * D2R; return [k.Ps[0] + k.Lr * Math.cos(a), k.Ps[1] + k.Lr * Math.sin(a), k.zL]; };
  // сильфон: ход дна
  k.bellowsTop = e => k.by1 + k.btr * e;
  k.stemPin = e => [k.bx, k.bellowsTop(e) + k.stem, k.zt];
  return k;
}

/* Деформация геометрии по состоянию стенда: base — исходные точки и нормали; fn(src[3], st, out[3], isNormal) */
export function deformable(geo, fn, normals = 'rigid') {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const base = pos.array.slice(), bn = nor ? nor.array.slice() : null;
  let last = null;
  geo.userData.deform = st => {
    const key = (st.f || 0).toFixed(4) + '|' + (st.e || 0).toFixed(4);
    if (key === last) return; last = key;
    const a = [0, 0, 0], o = [0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
      a[0] = base[i * 3]; a[1] = base[i * 3 + 1]; a[2] = base[i * 3 + 2];
      fn(a, st, o, false, i); pos.array[i * 3] = o[0]; pos.array[i * 3 + 1] = o[1]; pos.array[i * 3 + 2] = o[2];
      if (bn && normals === 'rigid') { a[0] = bn[i * 3]; a[1] = bn[i * 3 + 1]; a[2] = bn[i * 3 + 2]; fn(a, st, o, true, i); nor.array[i * 3] = o[0]; nor.array[i * 3 + 1] = o[1]; nor.array[i * 3 + 2] = o[2]; }
    }
    pos.needsUpdate = true;
    if (bn && normals === 'rigid') nor.needsUpdate = true; else geo.computeVertexNormals();
    geo.computeBoundingSphere();
  };
  return geo;
}
// поворот точки вокруг оси z через центр c на угол deg
export function rotZ(a, c, deg, o, isNormal) {
  const r = deg * D2R, cs = Math.cos(r), sn = Math.sin(r);
  const x = isNormal ? a[0] : a[0] - c[0], y = isNormal ? a[1] : a[1] - c[1];
  o[0] = (isNormal ? 0 : c[0]) + x * cs - y * sn; o[1] = (isNormal ? 0 : c[1]) + x * sn + y * cs; o[2] = a[2];
}

/* ---------- шкала: круглые числа делений (как рисует viewer.js, dialTexture) ---------- */
export function scaleOf(lo, hi) {
  const span = hi - lo, raw = span / 8, p10 = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(k => k * p10).find(x => span / x <= 10) || 10 * p10;
  const m = step / p10, minor = Math.abs(m - 2.5) < 1e-9 ? 5 : Math.abs(m - 2) < 1e-9 ? 4 : 5;
  return { step, minor, div: step / minor };
}

/* ---------- расчёт ---------- */
export function manoDefaults(dev) {
  const s = dev.signal || {};
  const lo = (s.lo && s.lo.v) || 0, hi = (s.hi && s.hi.v) || 1;
  return { p: +(lo + (hi - lo) * 0.5).toPrecision(3), puls: 0, faults: new Set() };
}
export function manoSim(dev) {
  let pv = null, frozen = null, mech = null, t = 0, lastPin = null;
  function step(st, dt, vals = {}) {
    const s = dev.signal || {};
    const lo = isFinite(vals.Pn) ? vals.Pn : (s.lo && s.lo.v) || 0;
    const hi = isFinite(vals.Pv) && vals.Pv > lo ? vals.Pv : Math.max(lo + 1e-6, (s.hi && s.hi.v) || 1);
    const span = hi - lo, cls = isFinite(vals.kl) && vals.kl > 0 ? vals.kl : (s.cls && s.cls.v) || 1.5;
    const bel = Math.round(vals.el || 0) === 1;
    t += dt;
    const notes = []; let state = 'ok';
    // давление у элемента: пульсации, засор канала штуцера (давление за пробкой застывает)
    let pin = st.p + (st.puls || 0) * span * 0.04 * Math.sin(t * 2 * Math.PI * 7);
    if (st.faults.has('clog')) { if (frozen === null) frozen = lastPin === null ? pin : lastPin; pin = frozen; notes.push('Канал штуцера засорён: давление за пробкой застыло, стрелка не следит за давлением (типовое).'); }
    else frozen = null;
    lastPin = pin;
    if (bel && st.faults.has('leak')) { pin *= 0.15; state = 'warn'; notes.push('Трещина в сильфоне: среда уходит в корпус, давление на дно почти не действует — показания сильно занижены (типовое).'); }
    // упругий элемент — линейно: деформация пропорциональна давлению
    let e = pin / span;
    if (!bel && st.faults.has('set')) { e += 0.04; state = 'warn'; notes.push('Остаточная деформация трубки после перегрузки: стрелка не возвращается к нулю, показания завышены (типовое).'); }
    let f = e - lo / span;
    if (st.faults.has('zero')) { f += 0.03; state = 'warn'; notes.push('Стрелка смещена на оси: без давления она не на нуле — показания сдвинуты на всю шкалу одинаково (типовое).'); }
    // люфт и заедание изношенного механизма: стрелка двигается, только когда разница больше зазора
    if (st.faults.has('wear')) {
      if (mech === null) mech = f;
      const gap = 0.015; if (f - mech > gap) mech = f - gap; else if (mech - f > gap) mech = f + gap;
      f = mech; state = 'warn'; notes.push('Износ трибко-секторного механизма: люфт — стрелка отстаёт и дёргается, при подъёме и сбросе давления показания разные (типовое).');
    } else mech = null;
    // упоры: стрелка не уходит ниже упорного штифта и дальше конца шкалы (положение упоров — типовое)
    const over = f > 1.0005, under = f < -0.0005;
    f = clamp(f, -0.02, 1.04);
    pv = pv === null ? f : pv + (f - pv) * (1 - Math.exp(-dt / 0.25));   // инерция стрелки (типовое)
    const reading = lo + pv * span, err = cls / 100 * span, sc = scaleOf(lo, hi);
    if (over) { state = 'range'; notes.push('Давление выше верхнего предела шкалы: стрелка у упора. Перегрузка грозит остаточной деформацией элемента — прибор заменить или поверить.'); }
    if (under && lo === 0 && st.p < 0) notes.push('Разрежение: у манометра шкала от нуля, стрелка лежит на упоре. Для разрежения — мановакуумметр или тягонапоромер.');
    const frac = (st.p - lo) / span;
    if (!over && frac > 0.75 && !st.faults.has('clog')) notes.push('Выше 3/4 шкалы: для постоянного давления манометр обычно подбирают так, чтобы рабочее давление было во второй трети шкалы (типовая рекомендация, не из документа).');
    if (st.puls > 0) notes.push('Пульсации давления: стрелка дрожит, механизм изнашивается быстрее. Помогают демпфер (дроссель) в штуцере или заполнение корпуса жидкостью — по документу прибора.');
    return { p: st.p, pin, e, f: pv, reading, deg: pv * 270, err, cls, div: sc.div, step: sc.step, lo, hi, span, state, notes, over, bel };
  }
  return { step };
}

/* ---------- вкладка «Работа» ---------- */
const num = v => Number(String(v).replace(',', '.'));
const kv = items => `<div class="kv">${items.map(([id, t]) => `<div><small>${t}</small><b id="${id}">—</b></div>`).join('')}</div>`;
const slider = (id, label, min, max, step, val) => `<div class="f"><label for="${id}">${label} <span id="${id}V"></span></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;

export function createWork({ dev, tpl, el, esc }) {
  const s = dev.signal || {}, unit = (s.unit) || 'МПа', $ = id => el.querySelector('#' + id) || document.querySelector('#liveControl #' + id);
  const st = manoDefaults(dev), sim = manoSim(dev), K = KIN(1);
  const src = (t, x) => `<p class="src">${esc(t)}${x ? ' — ' + esc(x) : ''}</p>`;
  const setText = (id, t) => { const e = $(id); if (e && e.textContent !== t) e.textContent = t; };
  const lo0 = (s.lo && s.lo.v) || 0, hi0 = (s.hi && s.hi.v) || 1, sp0 = hi0 - lo0;
  el.innerHTML = slider('p', `Давление, ${esc(unit)}`, +(lo0 - sp0 * 0.1).toPrecision(4), +(hi0 + sp0 * 0.15).toPrecision(4), +(sp0 / 400).toPrecision(3), st.p)
    + kv([['kRd', 'Показание'], ['kDeg', 'Угол стрелки'], ['kE', 'Деформация элемента'], ['kErr', 'Допуск по классу']])
    + kv([['kDiv', 'Цена деления'], ['kSt', 'Состояние']])
    + `<div id="notesG"></div>
    <details class="panel" open><summary>Как это работает</summary>
      <p class="src">${esc((s.principle && s.principle.src) || 'Принцип в документе не найден — типовое устройство, не проверено')}.</p>
      <p class="src">Трубка Бурдона — согнутая дугой трубка овального сечения, один конец впаян в держатель со штуцером, другой запаян в наконечник. Давление стремится скруглить сечение, и трубка разгибается: конец смещается на несколько миллиметров. Тяга передаёт ход на хвостовик зубчатого сектора, сектор поворачивает трибку на оси стрелки; волосок выбирает люфт в зацеплении. Стрелка проходит шкалу на 270°. У сильфонного исполнения давление растягивает гофрированный сильфон, ход дна передаётся через шток. На модели смещения увеличены для наглядности.</p>
      <p class="src">Угол стрелки = 270° × (P − НПИ) / (ВПИ − НПИ); передаточное число сектор → трибка на модели ${fmt(K.G, 1)} (типовое). Допускаемая погрешность — класс точности в процентах от диапазона шкалы.</p>
    </details>
    <details class="panel"><summary>Откуда числа</summary>
      ${src(`Шкала ${fmt(lo0, 3)}…${fmt(hi0, 3)} ${unit}`, s.hi && s.hi.src)}
      ${src(`Класс точности ${fmt((s.cls && s.cls.v) || 1.5, 2)}`, s.cls && s.cls.src)}
      ${src('Пульсации — задаёте вы')}
      ${slider('puls', 'Пульсации давления', 0, 1, 0.05, 0)}
    </details>`;
  $('p').addEventListener('input', e => { st.p = num(e.target.value); });
  $('puls').addEventListener('input', e => { st.puls = num(e.target.value); });
  let lastLim = '';
  return {
    st,
    step: (dt, vals) => sim.step(st, dt, vals),
    render(r) {
      // шкала поменялась во вкладке «Размеры» — ползунок по новой шкале
      const lim = r.lo + '|' + r.hi, sl = $('p');
      if (lim !== lastLim && sl) { lastLim = lim; sl.min = +(r.lo - r.span * 0.1).toPrecision(4); sl.max = +(r.hi + r.span * 0.15).toPrecision(4); sl.step = +(r.span / 400).toPrecision(3); }
      setText('pV', `${fmt(st.p, 3)} ${unit}`); setText('pulsV', st.puls > 0 ? `${fmt(st.puls * 4, 1)} % шкалы` : 'нет');
      setText('kRd', `${fmt(r.reading, 3)} ${unit}`); setText('kDeg', `${fmt(r.deg, 0)}°`);
      setText('kE', r.bel ? `ход дна ${fmt(r.e * K.btr, 1)} мм*` : `угол дуги −${fmt(r.e * K.dmax, 1)}°*`);
      setText('kErr', `±${fmt(r.err, 3)} ${unit} (кл. ${fmt(r.cls, 2)})`); setText('kDiv', `${fmt(r.div, 4)} ${unit}`);
      setText('kSt', r.state === 'range' ? 'у упора' : r.state === 'warn' ? 'внимание' : 'норма');
      const h = r.notes.map(n => `<div class="note">${esc(n)}</div>`).join('') + '<p class="src">* на модели, увеличено для наглядности</p>';
      if ($('notesG').innerHTML !== h) $('notesG').innerHTML = h;
    },
    view: r => ({ gauge: { f: r.f, e: r.e }, flow: 0.15 }),
    readout: r => ({ main: `${fmt(r.reading, 3)} ${unit}`, sub: `стрелка ${fmt(r.deg, 0)}° · кл. ${fmt(r.cls, 2)}`, alarm: false, warn: r.state !== 'ok' }),
    lcd: () => ''
  };
}
