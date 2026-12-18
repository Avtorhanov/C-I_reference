// Тепловой расходомер t-mass из деталей: врезной датчик и встраиваемое исполнение с фланцами.
export default {
  variants: [{ ins: 0, dl: 4, ng: 2 }, { ins: 1, dl: 0, ng: 1 }, { ins: 0, ng: 3, Dp: 15, dI: 10 }, { ins: 0, Dp: 1500, dI: 800, Lp: 1000, Dh: 220, Lh: 220 }, { ins: 1, Dp: 50, Dh: 70, Lh: 50 }, { ins: 1, Dp: 600 }, { ins: 0, Dp: 300, dI: 20, Lp: 80 }],
  need: { glow: 'tip', flow: 'pipe', lcd: 'lcd' },
  faults: { dirt: 'glow', cond: 'glow', short: 'flow' },
  old: ['ins', 'dl', 'ng', 'color', 'maker', 'model', 'Dp', 'Lp', 'dI', 'Dh', 'Lh']
};
