/* Расчёт работы приборов для 3D-стенда — без DOM, проверяется в node (tests/model3d.mjs).
 * uz   — ультразвуковой расходомер по времени прохождения (1–5 лучей, пути друг над другом или в вертикальной плоскости);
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
// смещение k-го луча из n от оси, доля радиуса, снизу вверх — как boff в js/model3d/viewer.js
export function boff(k, n, zc) {
  n = Math.max(1, Math.round(n)); zc = zc ?? 0.5;
  if (n === 1) return 0;
  if (n === 2) return k ? zc : -zc;
  if (n === 3) return [-zc, 0, zc][k] ?? 0;
  return -Math.cos((k + 1) * Math.PI / (n + 1));
}
export function uzSim(dev) {
  const s = dev.signal; let pv = null, flick = 0, onMask = [], noise = 0;
  function step(st, dt, vals) {
    const D = (vals.Dv || 96) / 1000, R = D / 2, phi = (vals.phi || 45) * Math.PI / 180, zc = vals.zc ?? 0.5;
    const nb = Math.max(1, Math.round(vals.nb || 3)), stacked = Math.round(vals.layout ?? 0) === 0;
    const cp = Math.cos(phi), sp = Math.sin(phi), zs = Array.from({ length: nb }, (_, k) => boff(k, nb, zc));
    const empty = st.faults.has('empty'), gas = st.faults.has('gas'), openIx = nb > 1 ? 1 : 0;
    flick += dt;
    if (flick > 0.35 || onMask.length !== nb) {
      flick = 0;
      // газ собирается вверху трубы: при путях друг над другом первым пропадает верхний (РЭ UFM 3030, 2.3), остальные — изредка (типовое)
      onMask = zs.map((z, i) => !gas || Math.random() > (stacked ? (i === nb - 1 ? 0.85 : 0.15) : 0.45));
      noise = gas ? (Math.random() - 0.5) * 0.3 : 0;
    }
    const beams = zs.map((z, i) => {
      const on = !empty && !(i === openIx && st.faults.has('sens_open')) && onMask[i];
      const ratio = chordRatio(Math.abs(z)), vch = st.v * ratio, L = 2 * R * Math.sqrt(1 - z * z) / sp;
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
    if (empty) { state = 'alarm'; msg = s.msg.empty; notes.push(`Ошибка на всех путях, расход нулевой — ${s.msg.empty}.`); }
    else if (st.faults.has('sens_open')) { msg = s.msg.open; notes.push(`Путь ${openIx + 1} не меряет — ${s.msg.open}. Расход по оставшимся путям — поведение типовое, в документе не описано.`); }
    if (gas && !empty) { state = 'warn'; msg = msg || s.msg.unrel; notes.push(stacked && nb > 1 ? `Газ вверху трубы: верхний путь ${nb} пропадает, показания скачут.` : 'Газ в жидкости: сигналы на путях пропадают, показания скачут.'); }
    // выше шкалы: ток упирается в 20 мА, конвертор пишет сообщение о превышении (текст — из документа; с какого расхода оно
    // появляется и уровень тока насыщения — не проверено, на модели — сразу выше Qмакс)
    const over = !empty && Math.abs(Q) > st.qmax * 1.001;
    if (over) { if (state === 'ok') state = 'range'; msg = msg || s.msg.over; notes.push(`Расход ${fmt(Math.abs(Q), 1)} м³/ч больше шкалы Qмакс ${fmt(st.qmax, 1)} м³/ч — ток упёрся в 20 мА, сообщение «${s.msg.over}». Порог сообщения и ток насыщения — не проверено.`); }
    if (Q < 0 && !empty) notes.push('Обратный поток: расходомер меряет в обоих направлениях, что выдаёт токовый выход при обратном потоке — по настройке направления, на модели 4 мА (не проверено).');
    const f = clamp(Q / st.qmax, 0, 1.0);
    const I = empty ? 4 : 4 + 16 * f;    // при пустой трубе расход нулевой → 4 мА (ток ошибки — не проверено)
    if (!empty && Math.abs(st.v) > 0 && Math.abs(st.v) < s.vmin.v) notes.push(`Скорость меньше ${fmt(s.vmin.v, 2)} м/с — погрешность больше (${s.vmin.src}).`);
    return { Q, vm: pv, I, beams, state, msg, notes, area, over };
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

/* ---------- тепловой (термомассовый) расходомер газа ----------
 * Типовая модель, в РЭ не описана (там только «термическая дисперсия», t-mass 300, с. 181): нагреваемый термометр держит
 * разность температур ΔT с газом; мощность нагрева по закону Кинга P = (a + b·√(ρ·v))·ΔT растёт с массовым расходом.
 * Массовый расход Qm = ρн·v·S (плотность при нормальных условиях — у выбранного газа), приведённый объёмный Qн = v·S.
 * Шкала тока — 0…Qmax, Qmax = ρн·vmax·S. */
export const GASES = { air: { name: 'Воздух', rho: 1.293 }, ng: { name: 'Природный газ', rho: 0.73 }, n2: { name: 'Азот', rho: 1.25 }, co2: { name: 'CO₂', rho: 1.977 } };
export function termoDefaults(dev) { return { v: 10, gas: 'air', tau: (dev.signal && dev.signal.tau && dev.signal.tau.def) || 1, faults: new Set() }; }
export function termoSim(dev) {
  const s = dev.signal || {}; let pv = null, jump = 0, jt = 0;
  const dT = 20, a = 0.06, b = 0.11;   // ΔT, коэффициенты Кинга — типовые, не из документа
  function step(st, dt, vals) {
    const D = (vals.Dp || 150) / 1000, S = Math.PI * D * D / 4, rho = (GASES[st.gas] || GASES.air).rho;
    const vmax = (s.vmax && s.vmax.v) || 40;
    let k = 1;   // во сколько раз датчик «видит» теплоотдачу против чистого
    if (st.faults.has('dirt')) k *= 0.7;
    jt += dt; if (jt > 0.4) { jt = 0; jump = st.faults.has('cond') && Math.random() < 0.45 ? 0.25 + Math.random() * 0.6 : 0; }
    const short = st.faults.has('short') ? 1 + 0.12 * Math.sin(performance.now() / 700) + 0.08 : 1;
    const v = Math.max(0, st.v), P = (a + b * Math.sqrt(rho * v)) * dT;          // Вт — нужная мощность
    const P0 = a * dT, Pseen = P0 + (P - P0) * k * short * (1 + jump);           // что видит электроника
    const vSeen = Math.pow(Math.max(0, Pseen / dT - a) / b, 2) / rho;            // обратный пересчёт по той же кривой
    pv = lag(pv, vSeen, dt, st.tau);
    const Qm = rho * pv * S * 3600, Qn = pv * S * 3600, Qmax = rho * vmax * S * 3600;
    const open = st.faults.has('open'), I = open ? 0 : 4 + 16 * clamp(Qm / Qmax, 0, 1);
    const notes = []; let state = 'ok';
    if (open) { state = 'alarm'; notes.push('Цепь выхода разорвана — тока нет.'); }
    if (st.faults.has('dirt')) notes.push('Налёт: теплоотдача меньше — расход занижен примерно на 30 % (типовое).');
    if (jump) { state = 'warn'; notes.push('Капля на нагреваемом термометре: скачок показаний вверх (типовое).'); }
    if (st.faults.has('short')) notes.push('Короткий прямой участок: датчик видит искажённый профиль — погрешность и колебания (типовое).');
    if (v > 70) notes.push('Больше 70 м/с: РЭ t-mass 300 советует точнее вводить рабочее давление — идёт поправка на скорость (с. 184).');
    return { Qm, Qn, I, P, Pseen, state, notes, Qmax, v: pv };
  }
  return { step };
}


/* ---------- сужающее устройство: давление вдоль трубы и связь расхода с перепадом (для наглядности, без DOM) ----------
 * Профиль — схема по качественной картине ISO 5167: давление начинает падать перед диафрагмой (поток разгоняется к
 * отверстию), минимум — в сжатом сечении струи около 0,5·D за диафрагмой, дальше давление восстанавливается к ~6·D, но
 * не целиком: безвозвратная потеря Δω/ΔP ≈ 1 − β^1,9 (ISO 5167-2, оценка для диафрагмы). Для своего прибора — не проверено.
 * xD — расстояние от диафрагмы в диаметрах трубы (поток в +x); результат — 1 до диафрагмы, 0 в сжатом сечении. */
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const VENA_D = 0.5;                                 // сжатое сечение, в D за диафрагмой (схема)
export function dpLoss(beta) { return clamp(1 - Math.pow(clamp(beta, 0.1, 0.9), 1.9), 0, 1); }
export function dpProfile(xD, beta = 0.6) {
  if (xD <= -0.3) return 1;
  if (xD <= VENA_D) return 1 - smooth((xD + 0.3) / (VENA_D + 0.3));
  return (1 - dpLoss(beta)) * smooth((xD - VENA_D) / (6 - VENA_D));
}
// расход по перепаду: Q / Qмакс = √(ΔP / ΔPмакс) — ΔPмакс отвечает Qмакс (верхний предел шкалы по перепаду)
export function qFromDp(dp, dpMax) { return dpMax > 0 ? Math.sqrt(Math.max(0, dp) / dpMax) : 0; }
