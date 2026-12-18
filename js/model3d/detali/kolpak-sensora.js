// Крышка сенсора вдоль −y: верх (0) — к измерительному модулю. Фильтр — диск от 0 до −4 в обойме,
// ниже — насадка (vid 0) или крышка сенсора, охватывающая фильтр (vid 1).
export default function (P, K) {
  const { D, Hc, vid, R } = P;
  const out = { filter: [K.cyl(R - 4, -4, 0, { seg: 48 })], rim: [], cap: [], vents: [], scover: [] };
  if (vid == 0) {
    out.rim.push(K.lathe([[R - 4, 0], [R, 0], [R, -4], [R - 4, -4], [R - 4, 0]], { seg: 56 }));
    // насадка: кольцо с расширением, внизу — бортик; окна по бокам
    const h = Math.max(12, Hc - 4);
    out.cap.push(K.lathe([[R - 3, -4], [R + 1, -4], [R + 1, -4 - h + 3], [R - 1, -4 - h], [R - 6, -4 - h], [R - 6, -4 - h + 2], [R - 3, -4 - h + 3], [R - 3, -4]], { seg: 56 }));
    out.vents.push(K.merge([0, 1, 2, 3].map(i => K.turn(K.cyl(4, R - 2.5, R + 2.5, { axis: 'x', seg: 16 }), 'y', 45 + i * 90).translate(0, -4 - h * 0.5, 0))));
  } else {
    out.scover.push(K.lathe([[R - 4, 0], [R + 2, 0], [R + 2, -18], [R, -20], [R - 6, -20], [R - 6, -18], [R - 4, -16], [R - 4, 0]], { seg: 56 }));
  }
  return out;
}
