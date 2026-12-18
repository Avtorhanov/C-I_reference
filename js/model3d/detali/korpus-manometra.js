// Корпус манометра: ось z, 0 — наружная сторона задней стенки, к стеклу +z (см. js/model3d/sim/manometr.js, KIN).
export default function (P, K) {
  const { s, osevoj } = P, R = 50 * s, ri = 48.5 * s;
  // задняя стенка: диск, у осевого штуцера — отверстие под шейку держателя
  const back = K.disc(ri + 0.5 * s);
  if (osevoj) back.holes.push(K.circle(7.5 * s, 0, -32 * s));
  const wall = K.slab(back, 0, 3 * s, { b: 0.4 * s, curve: 48 }).rotateX(Math.PI / 2);
  const side = K.lathe([[ri, 3 * s], [ri, 35 * s], [R, 35 * s], [R, 1.2 * s], [R - 1.2 * s, 0], [ri + 0.5 * s, 0]], { seg: 72, axis: 'z' });
  const rim = K.lathe([[ri - 0.2 * s, 33 * s], [R + 1 * s, 33.4 * s], [R + 1.5 * s, 35 * s], [R + 1.5 * s, 39.4 * s], [R + 0.6 * s, 40.5 * s], [46 * s, 40.5 * s], [46 * s, 39 * s], [ri + 0.3 * s, 39 * s], [ri + 0.3 * s, 34 * s], [ri - 0.2 * s, 34 * s]], { seg: 72, axis: 'z' });
  const glass = K.cyl(ri + 0.2 * s, 37.6 * s, 38.6 * s, { seg: 64, axis: 'z' });
  return { body: [K.merge([wall, side])], rim: [rim], glass: [glass] };
}
