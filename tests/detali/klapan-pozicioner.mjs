// Регулирующий клапан с МИМ и позиционером из деталей: НЗ/НО, характеристика, индикатор, Ду, ход, размер привода.
export default {
  variants: [
    { act: 0, har: 0, ind: 1 },
    { act: 1, har: 1, ind: 0, vvod: '1/2 NPT' },
    { act: 0, DN: 15, h: 6, Rm: 60 },
    { act: 1, DN: 200, h: 60, Rm: 220 },
    { act: 0, DN: 100, h: 40, Rm: 150, har: 1 },
    { act: 1, DN: 25, h: 15, Rm: 80, ind: 0 }
  ],
  need: { stroke: 'plug', valveFlow: 'seat', gaugeSup: 'gauges', gaugeOut: 'gauges', lcd: 'lcd' },
  faults: { leak: 'stroke', stick: 'stroke', noair: 'gaugeSup', fb: 'stroke' },
  old: []
};
