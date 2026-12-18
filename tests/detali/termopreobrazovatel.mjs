// Термопреобразователь (ТС или ТП) в защитной гильзе из деталей: виды гильзы, элемент, схема, что в головке; шаблон новый.
export default {
  variants: [
    { vid: 0, gv: 0, ip: 1, nw: 4 },
    { vid: 0, gv: 1, ip: 0, nw: 2 },
    { vid: 1, gv: 2, ip: 1, tc: 0 },
    { vid: 0, gv: 2, ip: 0, nw: 3, Dp: 57, Lm: 40 },
    { vid: 1, gv: 0, ip: 1, Dp: 530, Lm: 2000, Ln: 250, de: 8 },
    { vid: 0, gv: 1, ip: 1, Dp: 219, Lm: 120, Ln: 30, de: 3 }
  ],
  need: { glow: 'ce', flow: 'pipe' },
  faults: { open: 'glow', short: 'glow' },
  old: []
};
