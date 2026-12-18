// Газоанализатор из деталей: виды корпуса, сенсоры, насадка; подвижные части ↔ расчёт gaz; параметры прежних моделей.
export default {
  variants: [
    { housing: 0, sensor: 0, ng: 2, lugs: 1, stop: 1, mag: 1, capk: 0 },
    { housing: 0, sensor: 1, ng: 3, lugs: 0, capk: 1 },
    { housing: 1, sensor: 2, ng: 2, capk: 0 },
    { housing: 1, sensor: 3, ng: 3, capk: 1, Dk: 100, Gk: 160 },
    { housing: 2, sensor: 0, ng: 3, lugs: 1, mag: 1 },
    { housing: 2, sensor: 1, ng: 1, Dk: 160, Hh: 200, Ds: 60, Ht: 380 }
  ],
  need: { lampOn: 'irlamp', ray: 'ray', detMeas: 'detector', detRef: 'detector', glow: 'bead', ecGlow: 'ecell', lcd: 'lcd' },
  faults: { poison: 'glow', o2: 'glow', ec_old: 'ecGlow', lamp: 'lampOn' },
  old: ['housing', 'sensor', 'ng', 'lugs', 'stop', 'mag', 'capk', 'color', 'maker', 'model', 'Dk', 'Gk', 'Hh', 'Ht', 'Ds']
};
