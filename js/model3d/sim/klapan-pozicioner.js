/* Регулирующий клапан с мембранным исполнительным механизмом и позиционером: расчёт (без DOM, проверяется в node —
 * tests/model3d.mjs) и вкладка «Работа» 3D-стенда (createWork — тот же вид, что у js/model3d/sim/paneli.js).
 * Цепочка: ток 4–20 мА → задание хода w (0…100 %) → позиционер (PI-регулятор: сравнивает w с ходом, измеренным рычагом
 * обратной связи) → давление на выходе ≤ давления питания → камера привода (наполнение, утечка) → пружины: ход
 * пропорционален давлению в диапазоне пружин P0…P1 → шток с инерцией и трением → расход по характеристике клапана.
 * Числа из документа (давление питания, ход, минимальный ток) — в dev.signal со страницей (js/model3d/analiz.js);
 * диапазон пружин, коэффициенты регулятора, время наполнения, трение, R = 50 равнопроцентной — типовые, не проверено.
 * Файл: js/model3d/sim/klapan-pozicioner.js */

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lag = (pv, x, dt, tau) => (pv === null || !(tau > 0)) ? x : pv + (x - pv) * (1 - Math.exp(-dt / tau));
export const fmt = (v, d = 0) => (v === undefined || v === null || !isFinite(v)) ? '—' : Number(v).toFixed(d).replace('.', ',').replace(/^-0(,0+)?$/, '0$1');
const R_EQ = 50;   // диапазон регулирования равнопроцентной характеристики — типовой, не из документа

// расход в долях наибольшего по ходу x (0…1): линейная — x, равнопроцентная — R^(x−1); закрытый клапан — 0
export function harFlow(x, har) { if (x <= 0.002) return 0; return har ? Math.pow(R_EQ, clamp(x, 0, 1) - 1) : clamp(x, 0, 1); }
// шкала манометров: ближайшая стандартная не меньше 1,25 × давления питания (типовая, не из документа)
export function gaugeScale(p) { return [1, 1.6, 2.5, 4, 6, 10, 16].find(x => x >= p * 1.25) || 25; }

export function klapanDefaults(dev) { return { I: 12, faults: new Set() }; }
export function klapanSim(dev) {
  const s = (dev && dev.signal) || {};
  let x = null, pOut = 0, pa = 0;
  function step(st, dt, vals) {
    const act = Math.round(vals.act ?? 0), har = Math.round(vals.har ?? 0);
    const p0 = Math.max(0, vals.p0 ?? 0.2), p1 = Math.max(p0 + 0.05, vals.p1 ?? 1);
    const psup = st.faults.has('noair') ? 0 : Math.max(0, vals.psup ?? 2);
    const imin = (s.imin && s.imin.v) || 3.8;
    const I = st.faults.has('lowI') ? Math.min(st.I, imin - 0.8) : st.I;   // обрыв/просадка контура: ток ниже минимального
    const working = I >= imin;
    const w = clamp((I - 4) / 16, 0, 1);
    if (x === null) x = act === 0 ? 0 : 1;
    // позиционер меряет ход рычагом; разрегулировка — смещён ноль и плечо (типовая ошибка, величина не из документа)
    const xm = st.faults.has('fb') ? clamp(0.2 + x * 0.75, 0, 1) : x;
    const dir = act === 0 ? 1 : -1;   // НЗ: больше давления — больше открытие; НО — наоборот
    if (!working || psup <= 0) pOut = lag(pOut, 0, dt, 0.25);
    else {
      const err = w - xm;
      pOut += dir * err * (p1 - p0) * 1.3 * dt;     // интегральный регулятор (коэффициент типовой, не из документа)
      pOut = clamp(pOut, 0, psup);
    }
    // камера привода: наполнение через трубку, утечка через мембрану
    const leak = st.faults.has('leak') ? 4 : 0;
    pa += ((pOut - pa) / 0.35 - leak * pa) * dt;
    pa = clamp(pa, 0, Math.max(pOut, psup));
    const q = clamp((pa - p0) / (p1 - p0), 0, 1), xeq = act === 0 ? q : 1 - q;
    if (st.faults.has('stick')) {   // трение в сальнике: шток стоит, пока разница не превысит зону, потом срывается рывком
      const band = 0.08;
      if (Math.abs(xeq - x) > band) x = xeq - Math.sign(xeq - x) * 0.01;
    } else x = lag(x, xeq, dt, 0.45);
    x = clamp(x, 0, 1);
    const flow = harFlow(x, har), dev = (w - x) * 100;
    const notes = []; let state = 'ok';
    if (!working) { state = 'alarm'; notes.push(`Ток ${fmt(I, 2)} мА меньше минимального ${fmt(imin, 1)} мА — позиционер не регулирует, выход сброшен, клапан в положении безопасности (${act === 0 ? 'закрыт' : 'открыт'}). ${s.imin ? s.imin.src : 'Минимальный ток 3,8 мА — не проверено'}.`); }
    if (st.faults.has('noair')) { state = 'alarm'; notes.push(`Нет давления питания — пружины перевели клапан в положение безопасности: ${act === 0 ? 'НЗ закрылся' : 'НО открылся'}.`); }
    if (st.faults.has('leak')) notes.push(pOut >= psup * 0.99 && working ? 'Утечка: позиционер выдал всё давление питания, а в камере его меньше — клапан не доходит до задания.' : 'Утечка мембраны: позиционер держит выход выше, чем нужно по пружинам, — часть воздуха уходит.');
    if (st.faults.has('stick')) notes.push('Трение в сальнике: шток стоит, затем прыгает — ход качается вокруг задания (stick-slip).');
    if (st.faults.has('fb')) notes.push(`Обратная связь сбита: позиционер «видит» ${fmt(xm * 100, 0)} %, а по шкале ход ${fmt(x * 100, 0)} %.`);
    if (working && psup > 0 && Math.abs(dev) > 5 && state === 'ok') state = 'warn';
    if (working && psup > 0 && psup < p1 + 0.05 && w > 0.9 && act === 0) notes.push(`Давления питания ${fmt(psup, 1)} бар не хватает до конца диапазона пружин ${fmt(p1, 2)} бар — полного хода не будет.`);
    return { I, w, x, xm, pOut, pa, psup, flow, dev, state, notes, working, act, har, p0, p1 };
  }
  return { step };
}

/* ---------- вкладка «Работа» ---------- */
const num = v => Number(String(v).replace(',', '.'));
const kv = items => `<div class="kv">${items.map(([id, t]) => `<div><small>${t}</small><b id="${id}">—</b></div>`).join('')}</div>`;
const slider = (id, label, min, max, step, val, cap) => `<div class="f"><label for="${id}">${label} <span id="${id}V"></span></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"${cap ? ` data-cap="${cap}"` : ''}></div>`;

export function createWork({ dev, tpl, el, esc }) {
  const s = dev.signal || {}, $ = id => el.querySelector('#' + id) || document.querySelector('#liveControl #' + id);
  const src = (t, x) => `<p class="src">${esc(t)}${x ? ' — ' + esc(x) : ''}</p>`;
  const setText = (id, t) => { const e = $(id); if (e && e.textContent !== t) e.textContent = t; };
  const st = klapanDefaults(dev), sim = klapanSim(dev);
  let lastVals = {};
  el.innerHTML = slider('I', 'Ток сигнала', 3, 21, 0.01, st.I, 'I')
    + '<div class="seg" id="segI"><button type="button" data-i="4">4 мА</button><button type="button" data-i="8">8</button><button type="button" data-i="12">12</button><button type="button" data-i="16">16</button><button type="button" data-i="20">20</button></div>'
    + kv([['kW', 'Задание хода'], ['kX', 'Ход по шкале'], ['kP', 'Давление на привод'], ['kQ', 'Расход']])
    + kv([['kS', 'Питание'], ['kA', 'В камере привода'], ['kD', 'Отклонение'], ['kSt', 'Состояние']])
    + `<div id="notesK"></div>
    <details class="panel" open><summary>Как это работает</summary>
      <p class="src">${esc((s.principle && s.principle.src) || 'Принцип позиционера в тексте документа не найден — по шаблону: ток 4–20 мА сравнивается с ходом, измеренным через рычаг обратной связи; регулятор управляет i/p-преобразователем, пневмоусилитель даёт давление на привод (так в SAMSON 3730-3, с. 18–19).')}</p>
      <p class="src">Задание: 4 мА — 0 %, 20 мА — 100 % хода. Давление на мембрану сжимает пружины: в диапазоне пружин P0…P1 ход пропорционален давлению. У НЗ (воздух открывает) давление растёт с открытием, у НО (воздух закрывает) — падает. Расход — по характеристике: линейная — пропорционален ходу, равнопроцентная — R^(ход − 1), R = 50 (типовое).</p>
      <p class="src">Регулятор позиционера, наполнение камеры, трение — упрощённые, коэффициенты типовые, не из документа.</p>
    </details>
    <details class="panel"><summary>Откуда числа</summary>
      ${src('Давление питания', (s.psup && s.psup.src) || 'не проверено')}
      ${src('Ход', (s.stroke && s.stroke.src) || 'не проверено')}
      ${src('Вход', (s.input && s.input.src) || 'вход 4–20 мА — не проверено')}
      ${src('Минимальный ток', (s.imin && s.imin.src) || '3,8 мА — не проверено')}
      ${src('Характеристики', (s.chars && s.chars.src) || 'линейная и равнопроцентная — типовые, не проверено')}
      ${src('Диапазон пружин P0…P1', 'по табличке привода; в документах на позиционеры не приведён — не проверено (вкладка «Размеры»)')}
    </details>`;
  $('I').addEventListener('input', e => { st.I = num(e.target.value); });
  el.querySelector('#segI').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.I = Number(b.dataset.i); const sl = $('I'); if (sl) sl.value = st.I; });
  const notesHtml = r => r.notes.map(n => `<div class="note">${esc(n)}</div>`).join('');
  return {
    st,
    step: (dt, vals) => { lastVals = vals; return sim.step(st, dt, vals); },
    render(r) {
      setText('IV', `${fmt(st.I, 2)} мА`);
      setText('kW', r.working ? `${fmt(r.w * 100, 1)} %` : 'нет'); setText('kX', `${fmt(r.x * 100, 1)} %`);
      setText('kP', `${fmt(r.pOut, 2)} бар`); setText('kQ', `${fmt(r.flow * 100, 1)} %`);
      setText('kS', `${fmt(r.psup, 1)} бар`); setText('kA', `${fmt(r.pa, 2)} бар`);
      setText('kD', `${fmt(r.dev, 1)} %`); setText('kSt', r.state === 'alarm' ? 'авария' : r.state === 'warn' ? 'отклонение' : 'норма');
      const h = notesHtml(r), n = el.querySelector('#notesK'); if (n.innerHTML !== h) n.innerHTML = h;
    },
    view: r => { const sc = gaugeScale(lastVals.psup ?? 2); return { mv: { stroke: r.x, valveFlow: r.flow, gaugeSup: clamp(r.psup / sc, 0, 1), gaugeOut: clamp(r.pOut / sc, 0, 1) } }; },
    readout: r => ({ main: `${fmt(r.x * 100, 1)} % хода`, sub: `${fmt(r.I, 2)} мА · ${fmt(r.pOut, 2)} бар · расход ${fmt(r.flow * 100, 0)} %`, alarm: r.state === 'alarm', warn: r.state === 'warn' }),
    lcd: r => r.working ? `${fmt(r.x * 100, 1)}\n% ход\nw ${fmt(r.w * 100, 1)} %` : '',
    live: r => `${fmt(r.I, 2)} мА → задание ${fmt(r.w * 100, 0)} % → ${fmt(r.pOut, 2)} бар → ход ${fmt(r.x * 100, 0)} % → расход ${fmt(r.flow * 100, 0)} %`
  };
}
