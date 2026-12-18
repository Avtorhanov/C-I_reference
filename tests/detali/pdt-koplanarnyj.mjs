// Перепадчик 3051CD из деталей: варианты исполнения, подвижные части ↔ расчёт, параметры прежних моделей.
export default {
  variants: [{ pe: 0, nv: 3 }, { pe: 1, nv: 5 }, { pe: 2, nv: 3 }, { pe: 0, nv: 5, Dp: 57, beta: 0.4 }, { pe: 1, nv: 3, Dp: 219, Dh: 120, Lh: 120 }],
  need: { diaphragm: 'cell', eqHandle: 'valve_eq', plugH: 'line_H', plugL: 'line_L', flow: 'pipe', lcd: 'lcd' },
  faults: { clog_H: 'plugH', clog_L: 'plugL', eq_open: 'eqHandle' },
  old: ['color', 'maker', 'model', 'A', 'B', 'C', 'Hf', 'Dm', 'Hm', 'Dh', 'Lh', 'Hman', 'Ll', 'Dp', 'pe', 'beta', 'conn', 'elec']
};
