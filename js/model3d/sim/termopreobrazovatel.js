/* Термопреобразователь в защитной гильзе: расчёт и вкладка «Работа» 3D-стенда (шаблон shablony/termopreobrazovatel.json, sim «termop»).
 * Цепочка: температура среды → гильза (запаздывание первого порядка, τ — не проверено) → чувствительный элемент:
 *  - ТС: R(t) по МЭК 60751 (ГОСТ 6651, α = 0,00385): t ≥ 0 — R0·(1 + A·t + B·t²), t < 0 — ещё C·(t − 100)·t³;
 *    A = 3,9083·10⁻³, B = −5,775·10⁻⁷, C = −4,183·10⁻¹²; Pt100 — R0 = 100 Ом, Pt1000 — 1000 Ом. Медный 100М — R0·(1 + α·t),
 *    α = 4,28·10⁻³ (ГОСТ 6651, линейно — приближённо ниже 0 °C);
 *  - схема: 2-проводная — к R прибавляется сопротивление двух проводов линии, 3- и 4-проводная его убирают (равные провода);
 *  - ТП: ЭДС ≈ S·(tраб − tхол) — линейное приближение по одной точке таблицы МЭК 60584 (не по полиному стандарта —
 *    «приближённо»); преобразователь меряет температуру холодного спая и прибавляет её (компенсация);
 *  - преобразователь: обратный пересчёт в температуру, демпфирование, 4–20 мА по шкале НПИ…ВПИ, насыщение и ток аварии
 *    (обрыв, КЗ) — уровни из документа (dev.signal, js/model3d/analiz.js), иначе NAMUR NE 43 с пометкой «не проверено».
 * Неисправности: open — обрыв, short — КЗ ТС, line — по 5 Ом на провод при 2-проводной схеме, dirt — отложения в гильзе (τ ×4).
 * Без DOM: tpDefaults, tpSim, ptR, ptT, tcE проверяются в node (tests/model3d.mjs); createWork — панель для js/model3d/stend.js.
 * Файл: js/model3d/sim/termopreobrazovatel.js */
import { fmt } from './raschet.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lag = (pv, x, dt, tau) => (pv === null || !(tau > 0)) ? x : pv + (x - pv) * (1 - Math.exp(-dt / tau));

export const CVD = { A: 3.9083e-3, B: -5.775e-7, C: -4.183e-12, src: 'МЭК 60751 (ГОСТ 6651): A = 3,9083·10⁻³, B = −5,775·10⁻⁷, C = −4,183·10⁻¹²' };
export const RTD = [
  { name: 'Pt100', R0: 100, pt: true }, { name: 'Pt1000', R0: 1000, pt: true }, { name: '100М (медь)', R0: 100, cu: 4.28e-3 }
];
// термопары: S — ЭДС точки таблицы МЭК 60584, делённая на её температуру (мВ/°C); только для наглядности — «приближённо»
export const TC = [
  { name: 'K (ТХА)', S: 41.276 / 1000, ref: '41,276 мВ при 1000 °C', max: 1200 },
  { name: 'N (ТНН)', S: 36.256 / 1000, ref: '36,256 мВ при 1000 °C', max: 1200 },
  { name: 'J (ТЖК)', S: 42.919 / 760, ref: '42,919 мВ при 760 °C', max: 760 }
];
export function ptR(t, R0 = 100) {
  const { A, B, C } = CVD;
  return R0 * (1 + A * t + B * t * t + (t < 0 ? C * (t - 100) * t * t * t : 0));
}
// обратный пересчёт: выше R0 — корень квадратного уравнения, ниже — Ньютон по полной формуле
export function ptT(R, R0 = 100) {
  const { A, B } = CVD, q = R / R0;
  let t = (-A + Math.sqrt(Math.max(0, A * A - 4 * B * (1 - q)))) / (2 * B);
  if (q < 1) for (let i = 0; i < 8; i++) { const h = 0.01, f = ptR(t, R0) - R, d = (ptR(t + h, R0) - ptR(t - h, R0)) / (2 * h); t -= f / d; }
  return t;
}
const rtdR = (t, k) => { const s = RTD[k] || RTD[0]; return s.pt ? ptR(t, s.R0) : s.R0 * (1 + s.cu * t); };
const rtdT = (R, k) => { const s = RTD[k] || RTD[0]; return s.pt ? ptT(R, s.R0) : (R / s.R0 - 1) / s.cu; };
export const tcE = (t, tcj, k) => (TC[k] || TC[0]).S * (t - tcj);   // мВ

export function tpDefaults(dev) {
  const s = (dev && dev.signal) || {};
  return {
    T: 80, Tamb: 20, Rl: 2, tau: (s.tau && s.tau.v) || 30, damp: (s.damp && s.damp.v) ?? 2,
    lrv: (s.lrv && s.lrv.v) ?? 0, urv: (s.urv && s.urv.v) ?? 100, level: (s.alarm && s.alarm.level) || 'hi', faults: new Set()
  };
}
export function tpSim(dev) {
  const s = (dev && dev.signal) || {};
  const al = s.alarm || { hi: 21, lo: 3.6 }, sat = s.sat || { hi: 20.5, lo: 3.8 };
  let Tw = null, pv = null;
  function step(st, dt, vals = {}) {
    const vid = Math.round(vals.vid ?? 0), ts = Math.round(vals.ts ?? 0), nw = Math.round(vals.nw ?? 4), tc = Math.round(vals.tc ?? 0);
    const dirt = st.faults.has('dirt');
    // гильза: запаздывание; с отложениями — медленнее и чуть ближе к воздуху (теплоотвод по гильзе)
    const target = st.T - (dirt ? 0.03 * (st.T - st.Tamb) : 0);
    Tw = lag(Tw, target, dt, st.tau * (dirt ? 4 : 1));
    const notes = []; let state = 'ok', R = null, Rm = null, E = null, Tm = null, fail = false;
    if (vid === 0) {
      R = rtdR(Tw, ts);
      const Rl = st.Rl + (st.faults.has('line') ? 5 : 0), two = nw === 2 || st.faults.has('line');
      Rm = R + (two ? 2 * Rl : 0);
      if (st.faults.has('open')) { Rm = Infinity; fail = true; notes.push('Обрыв цепи ТС: сопротивление бесконечно — ток аварии.'); }
      else if (st.faults.has('short')) { Rm = 0.5; fail = true; notes.push('КЗ ТС: сопротивление около нуля — ток аварии.'); }
      if (!fail) Tm = rtdT(Rm, ts);
      if (!fail && two && Rl > 0) notes.push(`2-проводная схема: +${fmt(2 * Rl, 1)} Ом линии → завышение на ${fmt(Tm - Tw, 1)} °C. 3- и 4-проводная схемы это убирают.`);
    } else {
      E = tcE(Tw, st.Tamb, tc);
      if (st.faults.has('open')) { E = null; fail = true; notes.push('Обрыв термопары: ЭДС нет — ток аварии.'); }
      else Tm = E / (TC[tc] || TC[0]).S + st.Tamb;   // компенсация холодного спая: + температура клемм
      if (!fail && Tw > (TC[tc] || TC[0]).max) notes.push('Выше верхнего предела типа термопары по таблице — не проверено.');
    }
    if (dirt) notes.push('Отложения в гильзе: запаздывание ×4 и небольшое занижение (типовое).');
    if (fail) { state = 'alarm'; pv = null; }
    else pv = lag(pv, Tm, dt, st.damp);
    const span = st.urv - st.lrv, pct = !fail && span ? (pv - st.lrv) / span * 100 : 0;
    let I;
    if (fail) I = st.level === 'lo' ? al.lo : al.hi;
    else { I = clamp(4 + 16 * pct / 100, sat.lo, sat.hi); if (pct < 0 || pct > 100) { state = 'range'; notes.push('Температура вне шкалы — ток в насыщении.'); } }
    return { Tw, R, Rm, E, Tm, pv, pct, I, state, notes, vid };
  }
  return { step };
}

/* ---------- вкладка «Работа» ---------- */
const num = v => Number(String(v).replace(',', '.'));
const kv = items => `<div class="kv">${items.map(([id, t]) => `<div><small>${t}</small><b id="${id}">—</b></div>`).join('')}</div>`;
const slider = (id, label, min, max, step, val) => `<div class="f"><label for="${id}">${label} <span id="${id}V"></span></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;

export function createWork({ dev, tpl, el, esc }) {
  const s = dev.signal || {}, $ = id => el.querySelector('#' + id) || document.querySelector('#liveControl #' + id);
  const st = tpDefaults(dev), sim = tpSim(dev);
  const srcP = (t, x) => `<p class="src">${esc(t)}${x ? ' — ' + esc(x) : ''}</p>`;
  const setText = (id, t) => { const e = $(id); if (e && e.textContent !== t) e.textContent = t; };
  const al = s.alarm || { hi: 21, lo: 3.6, src: 'NAMUR NE 43 — не проверено' }, sat = s.sat || { hi: 20.5, lo: 3.8, src: 'NAMUR NE 43 — не проверено' };
  el.innerHTML = slider('T', 'Температура среды, °C', -50, 1200, 1, st.T)
    + slider('Tamb', 'Температура головки (холодный спай), °C', -40, 85, 1, st.Tamb)
    + slider('Rl', 'Сопротивление одного провода линии, Ом', 0, 20, 0.5, st.Rl)
    + kv([['kTw', 'Чувствительный элемент'], ['kRE', 'Сигнал элемента'], ['kTm', 'Измерено'], ['gI', 'Ток']])
    + `<div id="notesG"></div>
    <details class="panel" open><summary>Как это работает</summary>
      <p class="src">${esc((s.principle && s.principle.src) || 'Принцип в документе не найден — по шаблону, не проверено')}.</p>
      <p class="src">Среда нагревает гильзу, гильза — вставку: показание догоняет температуру с постоянной времени τ (на стенде — запаздывание первого порядка). ТС: сопротивление по ${esc(CVD.src)}; у Pt100 около 0,385 Ом/°C. 2-проводная схема прибавляет сопротивление двух проводов, 3- и 4-проводная — нет. ТП: ЭДС пропорциональна разности температур рабочего и холодного спаев (на стенде — линейно по одной точке таблицы МЭК 60584, приближённо: K — 41,276 мВ при 1000 °C, N — 36,256 мВ при 1000 °C, J — 42,919 мВ при 760 °C); преобразователь прибавляет температуру клемм.</p>
      <p class="src">Ток: 4 мА — НПИ, 20 мА — ВПИ, за шкалой — насыщение ${fmt(sat.lo, 2)} / ${fmt(sat.hi, 2)} мА; обрыв или КЗ элемента — ток аварии ${fmt(al.hi, 2)} мА (высокий) или ${fmt(al.lo, 2)} мА (низкий).</p>
    </details>
    <details class="panel"><summary>Настройка</summary>
      <div class="grid2">
        <div class="f"><label for="lrv">НПИ (4 мА), °C</label><input class="num" id="lrv" type="number" step="any" inputmode="decimal" value="${st.lrv}"></div>
        <div class="f"><label for="urv">ВПИ (20 мА), °C</label><input class="num" id="urv" type="number" step="any" inputmode="decimal" value="${st.urv}"></div>
      </div>
      ${srcP('Шкала', s.lrv && s.lrv.src)}
      <div class="lab">Уровень аварии</div><div class="seg" id="segAl"><button type="button" data-l="hi">высокий ${fmt(al.hi, 2)} мА</button><button type="button" data-l="lo">низкий ${fmt(al.lo, 2)} мА</button></div>
      ${slider('tau', 'Постоянная времени гильзы τ, с', 0, 120, 1, st.tau)}${srcP('τ гильзы', (s.tau && s.tau.src) || 'типовое, не проверено')}
      ${slider('damp', 'Демпфирование, с', 0, 32, 0.5, st.damp)}${srcP('Демпфирование', s.damp && s.damp.src)}
    </details>
    <details class="panel"><summary>Откуда числа</summary>
      ${srcP(`Ток аварии ${fmt(al.hi, 2)} / ${fmt(al.lo, 2)} мА`, al.src)}${srcP(`Насыщение ${fmt(sat.lo, 2)} / ${fmt(sat.hi, 2)} мА`, sat.src)}
      ${srcP('НСХ ТС', CVD.src)}${srcP('ЭДС ТП', 'линейно по точке таблицы МЭК 60584 — приближённо, не проверено')}
    </details>`;
  const paintAl = () => el.querySelectorAll('#segAl button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === st.level));
  $('segAl').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.level = b.dataset.l; paintAl(); });
  paintAl();
  for (const k of ['T', 'Tamb', 'Rl', 'tau', 'damp']) $(k).addEventListener('input', e => { st[k] = num(e.target.value); });
  $('lrv').addEventListener('change', e => { const v = num(e.target.value); if (isFinite(v) && v < st.urv) st.lrv = v; });
  $('urv').addEventListener('change', e => { const v = num(e.target.value); if (isFinite(v) && v > st.lrv) st.urv = v; });
  let last = -1;
  return {
    st,
    step: (dt, vals) => { const r = sim.step(st, dt, vals); r.ts = Math.round(vals.ts ?? 0); r.tc = Math.round(vals.tc ?? 0); return r; },
    render(r) {
      if (r.vid !== last) { last = r.vid; const row = $('Rl') && $('Rl').closest('.f'); if (row) row.hidden = r.vid === 1; }
      setText('TV', `${fmt(st.T, 0)} °C`); setText('TambV', `${fmt(st.Tamb, 0)} °C`); setText('RlV', `${fmt(st.Rl, 1)} Ом`);
      setText('tauV', `${fmt(st.tau, 0)} с`); setText('dampV', `${fmt(st.damp, 1)} с`);
      setText('kTw', `${fmt(r.Tw, 1)} °C`);
      setText('kRE', r.vid === 0 ? (isFinite(r.Rm) ? `${fmt(r.Rm, 2)} Ом (${RTD[r.ts] ? RTD[r.ts].name : 'Pt100'})` : '∞ Ом') : (r.E === null ? 'нет ЭДС' : `${fmt(r.E, 3)} мВ (${(TC[r.tc] || TC[0]).name})`));
      setText('kTm', r.pv === null ? 'авария' : `${fmt(r.pv, 1)} °C`); setText('gI', `${fmt(r.I, 2)} мА`);
      const h = r.notes.map(n => `<div class="note">${esc(n)}</div>`).join(''); if ($('notesG').innerHTML !== h) $('notesG').innerHTML = h;
    },
    view: r => ({ flow: 0.5, heat: clamp((r.Tw + 50) / 650, 0, 1) }),
    readout: r => ({ main: `${fmt(r.I, 2)} мА`, sub: r.pv === null ? 'авария: обрыв или КЗ элемента' : `${fmt(r.pv, 1)} °C · ${r.vid === 0 ? (isFinite(r.Rm) ? fmt(r.Rm, 2) + ' Ом' : '') : (r.E === null ? '' : fmt(r.E, 3) + ' мВ')}`, alarm: r.state === 'alarm', warn: r.state === 'range' }),
    lcd: () => ''
  };
}
