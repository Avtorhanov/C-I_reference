// Вихревой расходомер из деталей: проточная часть, тело обтекания, сенсор вихрей, стойка, корпус электроники.
export default {
  variants: [{}, { dv: 50, Df: 160, K: 125, L: 170, H: 300, C: 18, db: 14 }, { dv: 200, Df: 340, K: 295, L: 350, H: 560, C: 26, db: 56 }, { dv: 15, Df: 95, K: 65, L: 120, H: 220, C: 14, db: 4 }, { dv: 600, Df: 900, K: 800, L: 800, H: 1100, C: 60, db: 180 }],
  need: { flow: 'body', vprobe: 'probe', lcd: 'lcd' },
  faults: { probe_r: 'vprobe', stuck: 'vprobe', vibration: 'flow' },
  old: ['dv', 'Df', 'K', 'L', 'H', 'C', 'db']
};
