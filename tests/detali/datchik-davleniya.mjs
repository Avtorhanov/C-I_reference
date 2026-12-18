// Датчик давления из деталей.
export default {
  variants: [{ conn: 0, hous: 0, ind: 1, ng: 2 }, { conn: 1, hous: 0, ind: 0, ng: 1 }, { conn: 2, hous: 1 }, { conn: 0, hous: 1, Dp: 219 }],
  need: { diaphragm: 'cell', plugH: 'line', flow: 'pipe', lcd: 'lcd' },
  faults: { clog_H: 'plugH', clog_L: 'plugL', eq_open: 'eqHandle' },
  old: ['conn', 'hous', 'ind', 'ng', 'color', 'maker', 'model', 'Dm', 'Hm', 'Dh', 'Lh', 'Hs', 'Dp']
};
