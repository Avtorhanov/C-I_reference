/* Расчёт сигнала датчика разности давлений для 3D-стенда (шаблон pdt-koplanarnyj).
 * Без зависимостей: работает и в браузере, и в node (tests/model3d.mjs).
 * Числа прибора (ВПИ, аварийные токи, питание) приходят из файла прибора js/model3d/pribory/*.json —
 * сюда ничего не вписано «из головы». Упрощения названы в комментариях. */

const P_STATIC = 10000;   // мбар, статическое давление в линии — только для расчёта засоров, на выход не влияет

export function defaults(dev) {
  const s = dev.signal;
  return {
    dp: s.urv.v * 0.5,                      // перепад на сужающем устройстве, мбар
    lrv: s.lrv.v, urv: s.urv.v,
    transfer: s.transfer.v,                 // 'lin' | 'sqrt'
    damping: s.damping.v,
    alarmSet: s.alarm.set, alarmLevel: s.alarm.level,
    U: 24, R: 250,                          // питание и сопротивление контура — задаёт пользователь
    faults: new Set()
  };
}

export function createSim(dev) {
  const s = dev.signal;
  let frozenH = null, frozenL = null, pv = null;

  function step(st, dt) {
    // датчик избыточного давления (signal.gauge): одна камера, давление «−» — атмосфера; засор линии застывает весь сигнал
    let pH = s.gauge ? P_STATIC + st.dp : P_STATIC + st.dp / 2, pL = s.gauge ? P_STATIC : P_STATIC - st.dp / 2;
    // засор: давление за пробкой застывает на значении в момент засора (упрощение; в жизни ещё дрейф)
    if (st.faults.has('clog_H')) { if (frozenH === null) frozenH = pH; pH = frozenH; } else frozenH = null;
    if (st.faults.has('clog_L')) { if (frozenL === null) frozenL = pL; pL = frozenL; } else frozenL = null;
    const sensed = st.faults.has('eq_open') ? 0 : pH - pL;

    // демпфирование — звено первого порядка с постоянной времени, как задано в приборе
    if (pv === null || !(st.damping > 0)) pv = sensed;
    else pv += (sensed - pv) * (1 - Math.exp(-dt / st.damping));

    const span = st.urv - st.lrv;
    const frac = span ? (pv - st.lrv) / span : 0;
    let f = Math.min(1, Math.max(0, frac));
    if (st.transfer === 'sqrt') f = Math.sqrt(f);   // отсечка малых расходов — не проверено, не моделируется
    let I = 4 + 16 * f;
    const notes = [];
    let state = 'ok';
    if (frac < 0 || frac > 1) { state = 'range'; notes.push('Вне шкалы: ток показан на границе 4 или 20 мА. ' + s.saturation.src + '.'); }

    if (st.faults.has('elec')) {
      const set = s.alarm.sets[st.alarmSet] || s.alarm.sets.std;
      I = st.alarmLevel === 'lo' ? set.lo : set.hi;
      state = 'alarm';
      notes.push(`Аварийный сигнал ${st.alarmLevel === 'lo' ? '≤' : '≥'} ${fmt(I, 2)} мА (${set.name}; ${s.alarm.src}).`);
    }

    const sup = s.supply, ref = sup.ref || 'с. 87';   // страница документа о питании (у созданных в справочнике — своя)
    const Rmax = sup.k * (st.U - sup.min);   // формула из документа
    let limited = false;
    if (st.faults.has('open')) { I = 0; state = 'open'; notes.push('Цепь разорвана — тока нет.'); }
    else if (st.U < sup.min) { I = 0; state = 'nopower'; notes.push(`Питание ${fmt(st.U, 1)} В ниже ${fmt(sup.min, 1)} В — прибор не включается (${ref}).`); }
    else if (st.R > 0) {
      // на клеммах должно остаться не меньше минимального напряжения: ток не больше (U − Umin) / R
      const Imax = (st.U - sup.min) / st.R * 1000;
      if (I > Imax) { I = Imax; limited = true; notes.push(`Сопротивление ${fmt(st.R)} Ом больше допустимого ${fmt(Math.max(0, Rmax))} Ом (Rmax = ${fmt(sup.k, 1)} × (U − ${fmt(sup.min, 1)}), ${ref}): ток упирается в ${fmt(Imax, 2)} мА.`); }
    }
    if (st.U > sup.max) notes.push(`Питание выше ${fmt(sup.max, 1)} В — за пределом документа (${ref}).`);
    if (st.R < sup.hartMin && state !== 'open') notes.push(`Для связи HART нужно не меньше ${sup.hartMin} Ом в контуре (${sup.hartSrc || (dev.user ? "не проверено" : ref)}).`);

    return { pH, pL, sensed, pv, pct: frac * 100, I, state, limited, Rmax, notes, defl: Math.max(-1, Math.min(1, sensed / s.url.v)) };
  }

  function reset() { frozenH = frozenL = pv = null; }
  return { step, reset };
}

// проверка настройки шкалы по пределам из документа
export function checkRange(dev, lrv, urv) {
  const s = dev.signal, w = [];
  if (urv > s.url.v || lrv > s.url.v) w.push(`Выше ВПИ датчика ${fmt(s.url.v, 2)} ${s.unit} (${s.url.src}).`);
  if (dev.rangeCode && Math.min(lrv, urv) < -s.url.v) w.push(`Ниже нижнего предела сенсора −${s.url.v} ${s.unit}.`);
  if (Math.abs(urv - lrv) < s.minSpan.v) w.push(`Шкала меньше минимальной ${fmt(s.minSpan.v, 2)} ${s.unit} (${s.minSpan.src}).`);
  if (urv < lrv) w.push('Верхний предел меньше нижнего — характеристика убывающая (20 мА при меньшем перепаде).');
  return w;
}

export function fmt(v, d = 0) {
  if (!isFinite(v)) return '—';
  return v.toFixed(d).replace('.', ',').replace('-', '−');
}
