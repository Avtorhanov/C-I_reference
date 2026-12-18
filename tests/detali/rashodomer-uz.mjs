// Ультразвуковой расходомер (UFM 3030) из деталей: исполнения, число и расположение путей, корпус конвертора, вводы, Ду.
export default {
  variants: [
    { ver: 0, conv: 0, nb: 3, layout: 0, ng: 2 },
    { ver: 1, conv: 0, nb: 5, layout: 1, ng: 3 },
    { ver: 0, conv: 1, nb: 1, ng: 1, mag: 1 },
    { ver: 1, conv: 1, nb: 2, layout: 0, ng: 3 },
    { ver: 0, conv: 0, nb: 4, layout: 0, ng: 3, Dv: 300, Df: 460, D1: 410, nbo: 12, L: 500, Hf: 28, Do: 420, M: 750 },
    { ver: 1, conv: 0, nb: 2, layout: 1, ng: 1, Dv: 25, Df: 115, D1: 85, nbo: 4, L: 200, Hf: 16, Do: 80, phi: 30, zc: 0.7 }
  ],
  need: { flow: 'body', txA: 'pp', txB: 'pp', lcd: 'lcd' },
  faults: { empty: 'flow' },
  old: ['ver', 'conv', 'nb', 'layout', 'dl', 'keys', 'mag', 'ng', 'color', 'maker', 'model', 'Dv', 'Df', 'D1', 'nbo', 'L', 'M', 'Do', 'Hf', 'phi', 'zc', 'Dh', 'Lh', 'ca', 'cb', 'cc']
};
