// Показывающий манометр из деталей: трубка Бурдона или сильфон, радиальный или осевой штуцер, размеры корпуса.
export default {
  variants: [
    { el: 0, shtu: 0 }, { el: 0, shtu: 1 }, { el: 1, shtu: 0 }, { el: 1, shtu: 1 },
    { el: 0, shtu: 0, D: 40, Dp: 20 }, { el: 0, shtu: 1, D: 250 }, { el: 1, shtu: 0, D: 160, Dp: 300 }, { el: 0, shtu: 0, Pn: -0.1, Pv: 0.15, kl: 2.5 }
  ],
  need: { gaugeTube: 'tube', gaugeBellows: 'bellows', gaugeLink: 'link', gaugeSector: 'sector', gaugeNeedle: 'needle' },
  faults: { zero: 'gaugeNeedle', wear: 'gaugeSector', set: 'gaugeTube', leak: 'gaugeBellows' },
  old: []
};
