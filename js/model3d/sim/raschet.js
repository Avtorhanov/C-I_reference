/* Расчёт работы приборов для 3D-стенда — без DOM, проверяется в node (tests/model3d.mjs).
 * uz   — ультразвуковой расходомер по времени прохождения (три луча);
 * vihr — вихревой расходомер (вихревая дорожка Кармана);
 * gaz  — стационарный газоанализатор с ИК, термокаталитическим, электрохимическим или ФИД-сенсором.
 * Числа прибора (диапазоны, токи, пороги, время отклика) приходят из описания прибора dev.signal —
 * их выбирает js/model3d/analiz.js из текста документа со страницей; чего там нет, помечено «не проверено».
 * Упрощения названы в комментариях. Файл: js/model3d/sim/raschet.js */

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lag = (pv, x, dt, tau) => (pv === null || !(tau > 0)) ? x : pv + (x - pv) * (1 - Math.exp(-dt / tau));
export const fmt = (v, d = 0) => (v === undefined || v === null || !isFinite(v)) ? '—' : Number(v).toFixed(d).replace('.', ',').replace(/^-0(,0+)?$/, '0$1');

/* ---------- ультразвуковой: tAB = L / (C0 + V·cosφ), tBA = L / (C0 − V·cosφ), Vm = Gk·(tBA − tAB)/(tAB·tBA) ---------- */
// профиль турбулентного потока (степень 1/7): средняя по хорде на смещении z (доля радиуса) к средней по сечению
function chordRatio(z) {
  const n = 7, mean = 2 * n * n / ((n + 1) * (2 * n + 1));   // средняя к максимальной = 0,8167
  const h = Math.sqrt(Math.max(0, 1 - z * z)); let s = 0; const N = 60;
  for (let i = 0; i < N; i++) { const y = -h + (i + 0.5) * 2 * h / N, r = Math.sqrt(y * y + z * z); s += Math.pow(Math.max(0, 1 - r), 1 / n); }
  return (s / N) / mean;
}
export function uzDefaults(dev) {
  const s = dev.signal;
  return { v: 2, c0: s.c0.v, qmax: s.qmax.v, tau: s.tau.v, faults: new Set() };
}
export function uzSim(dev) {
  const s = dev.signal; let pv = null, flick = 0, onMask = [true, true, true], noise = 0;
  function step(st, dt, vals) {
    const D = (vals.Dv || 96) / 1000, R = D / 2, phi = (vals.phi || 45) * Math.PI / 180, zc = vals.zc ?? 0.5;
    const cp = Math.cos(phi), sp = Math.sin(phi), zs = [0, zc, -zc];
    const empty = st.faults.has('empty'), gas = st.faults.has('gas');
    flick += dt;
    if (flick > 0.35) { flick = 0; onMask = zs.map(() => !gas || Math.random() > 0.45); noise = gas ? (Math.random() - 0.5) * 0.3 : 0; }
    const beams = zs.map((z, i) => {
      const on = !empty && !(i === 1 && st.faults.has('sens_open')) && onMask[i];
      const ratio = chordRatio(z), vch = st.v * ratio, L = 2 * R * Math.sqrt(1 - z * z) / sp;
      const tAB = L / (st.c0 + vch * cp), tBA = L / (st.c0 - vch * cp);
      // по каждому лучу — скорость по формуле РЭ, приведённая к средней по сечению (веса каналов — не проверено)
      const vi = (L / (2 * cp)) * (tBA - tAB) / (tAB * tBA) / ratio;
      return { on, tAB, tBA, dt: tBA - tAB, vi, k: clamp(cp * st.v / st.c0 * 60, -0.6, 0.6) };
    });
    const ok = beams.filter(b => b.on);
    let vm = ok.length ? ok.reduce((a, b) => a + b.vi, 0) / ok.length : 0;
    vm *= 1 + noise;
    pv = lag(pv, vm, dt, st.tau);
    const area = Math.PI * R * R, Q = pv * area * 3600;
    const notes = []; let state = 'ok', msg = '';
    if (empty) { state = 'alarm'; msg = s.msg.empty; notes.push(`Ошибка на всех трёх каналах, расход нулевой — ${s.msg.empty}.`); }
    else if (st.faults.has('sens_open')) { msg = s.msg.open; notes.push(`Канал 2 не меряет — ${s.msg.open}. Расход по двум оставшимся каналам — поведение типовое, в документе не описано.`); }
    if (gas && !empty) { state = 'warn'; msg = msg || s.msg.unrel; notes.push('Газ в жидкости: сигналы на каналах пропадают, показания скачут.'); }
    if (!empty && Math.abs(Q) > 2 * st.qmax) { state = 'warn'; msg = s.msg.over; notes.push(`Расход больше 2 × Qмакс — ${s.msg.over}.`); }
    if (Q < 0 && !empty) notes.push('Обратный поток: расходомер меряет в обоих направлениях, что выдаёт токовый выход при обратном потоке — по настройке направления, на модели 4 мА (не проверено).');
    const f = clamp(Q / st.qmax, 0, 1.0);
    const I = empty ? 4 : 4 + 16 * f;    // при пустой трубе расход нулевой → 4 мА (ток ошибки — не проверено)
    if (!empty && Math.abs(st.v) > 0 && Math.abs(st.v) < s.vmin.v) notes.push(`Скорость меньше ${fmt(s.vmin.v, 2)} м/с — погрешность больше (${s.vmin.src}).`);
    return { Q, vm: pv, I, beams, state, msg, notes, area };
  }
  return { step };
}

/* ---------- вихревой: f = St·v/d, K = N/Q ---------- */
export function vihrDefaults(dev) {
  const s = dev.signal;
  return { v: (s.vmin.v + s.vmax.v) / 3, medium: s.medium || 'liq', tau: s.tau.v, faults: new Set() };
}
export function vihrSim(dev) {
  const s = dev.signal; let pv = null, t = 0;
  function step(st, dt, vals) {
    t += dt;
    const d = (vals.dv || 100) / 1000, db = (vals.db || 28) / 1000, area = Math.PI * d * d / 4;
    const rng = s.ranges[st.medium] || s.ranges.liq;
    const f = s.St.v * st.v / db;   // частота срыва вихрей, Гц
    let sig = 1;                     // сила сигнала зонда, 0…1
    if (st.faults.has('probe_r')) sig = 0.35;
    if (st.faults.has('stuck')) sig = 0;
    const notes = []; let state = 'ok', fSeen = f;
    // слабый сигнал теряется на малых скоростях (порог — не проверено)
    const lost = sig === 0 || (sig < 1 && st.v < rng[0] * 3);
    if (st.v < rng[0]) { fSeen = 0; notes.push(`Скорость ниже нижнего предела ${fmt(rng[0], 1)} м/с для этой среды — прибор показывает ноль (${s.rangeSrc}).`); }
    else if (lost) { fSeen = 0; state = 'warn'; notes.push(sig === 0 ? 'Сигнала от зонда нет — расход есть, прибор показывает ноль.' : 'Сигнал зонда затухает — при малом расходе прибор показывает ноль.'); }
    if (st.faults.has('vibration')) { fSeen = Math.max(fSeen, s.St.v * rng[0] * 1.3 / db * (0.8 + 0.4 * Math.sin(t * 3))); state = 'warn'; notes.push('Вибрация трубы воспринимается как вихри: при нулевом расходе прибор показывает расход.'); }
    if (st.v > rng[1]) { state = 'warn'; notes.push(`Скорость выше верхнего предела ${fmt(rng[1], 1)} м/с для этой среды (${s.rangeSrc}).`); }
    const vSeen = fSeen * db / s.St.v;
    pv = lag(pv, vSeen, dt, st.tau);
    const Q = pv * area * 3600, qmax = rng[1] * area * 3600;
    const I = 4 + 16 * clamp(Q / qmax, 0, 1);
    const K = s.St.v / (db * area * 1000);   // K = N / Q = f / Q: импульсов на литр, от скорости не зависит
    return { f, fSeen, Q, qmax, I, K, state, notes, sig };
  }
  return { step };
}

/* ---------- газоанализатор: диффузия через фильтр (звено с T0,9), сенсор, 4–20 мА, пороги ---------- */
export function gazDefaults(dev) {
  return { c: 0, faults: new Set() };
}
export function gazSim(dev) {
  const s = dev.signal; let cin = 0, shown = null, warm = 0;
  function step(st, dt, vals) {
    const sensor = Math.round(vals.sensor ?? s.sensorDef ?? 0), hi = s.range.hi;
    const t90 = (s.t90[sensor] ?? s.t90.def).v * (st.faults.has('filter') ? 6 : 1);
    const tau = t90 / 2.303;                      // T0,9 первого порядка = 2,3 τ
    cin = lag(cin, st.c, dt, tau);
    warm += dt;
    let sens = 1; const notes = []; let state = 'ok', mode = '';
    if (sensor === 1 && st.faults.has('poison')) sens *= 0.4;
    if (sensor === 1 && st.faults.has('o2')) sens *= 0.3;
    if (sensor === 2 && st.faults.has('ec_old')) sens *= 0.55;
    if (sensor === 3 && st.faults.has('lamp')) sens *= 0.4;
    // ИК: измерительный канал ослабляется газом (Бугер — Ламберт), опорный нет; концентрация — по отношению
    const k = 1.2, meas = Math.exp(-k * cin / hi), dirt = (sensor === 0 && st.faults.has('dirty')) ? 0.45 : 1;
    const ratio = (meas * dirt) / (1 * dirt);
    let reading = sensor === 0 ? -Math.log(ratio) / k * hi : cin * sens;
    if (st.faults.has('filter')) notes.push(`Фильтр забит: отклик в ${fmt(6)} раз медленнее, T0,9 ≈ ${fmt(t90)} с.`);
    let I;
    if (st.faults.has('nosensor')) { state = 'alarm'; mode = 'Обрыв датчика'; I = s.currents.nosensor.v; reading = NaN; notes.push(`Нет связи с сенсором — ток ${fmt(I, 1)} мА (${s.currents.nosensor.src}).`); }
    else {
      const f = reading / hi;
      I = 4 + 16 * clamp(f, 0, 1);
      if (reading > hi) { state = 'warn'; mode = 'Превышение диапазона'; I = s.currents.over.v; notes.push(`Выше диапазона — ток ${fmt(I, 1)} мА (${s.currents.over.src}).`); }
    }
    if (sens < 1) notes.push('Чувствительность снижена — показания занижены.');
    if (sensor === 0 && st.faults.has('dirty')) notes.push('Света меньше в обоих каналах, отношение сигналов не меняется — показания почти те же.');
    shown = isFinite(reading) ? reading : null;
    const al = s.alarms.map(a => ({ ...a, on: shown !== null && shown >= a.v }));
    if (al.some(a => a.on) && state === 'ok') state = 'warn';
    return { cin, reading: shown, I, state, mode, notes, al, meas: meas * dirt, ref: dirt, heat: sensor === 1 ? clamp(cin * sens / hi, 0, 1) : 0, t90 };
  }
  return { step };
}
