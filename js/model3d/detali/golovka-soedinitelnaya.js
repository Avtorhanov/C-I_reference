// Головка вдоль y: начало — низ горловины (порт bottom), дно колодки на высоте hk, крышка сверху; ввод — по +x.
export default function (P, K) {
  const { ip, Rh, Hh, rn, rv, yc, hk } = P;
  const body = [
    K.lathe([[rn + 0.4, 0], [16, 0], [16, 12], [Rh - 2, 17], [Rh, 20], [Rh, Hh], [Rh - 3.5, Hh], [Rh - 3.5, 18], [5, 18], [5, 14], [rn + 0.4, 14], [rn + 0.4, 0]], { seg: 56 }),
    // прилив под кабельный ввод
    K.lathe([[rv + 0.4, Rh - 5], [13, Rh - 5], [13, Rh + 4], [11.5, Rh + 6], [rv + 0.4, Rh + 6], [rv + 0.4, Rh - 5]], { axis: 'x', seg: 32 }).translate(0, yc, 0),
    // рёбра на горловине
    ...K.around(4, q => K.box(3, 6, 10).translate(0, 14, 15.5).rotateY(q + Math.PI / 4))
  ];
  const lid = [K.lathe([[0, Hh + 16], [Rh * 0.55, Hh + 16], [Rh * 0.8, Hh + 13], [Rh + 1.5, Hh + 6], [Rh + 1.5, Hh], [Rh - 3.6, Hh], [Rh - 3.6, Hh + 4], [0, Hh + 9]], { seg: 56 })];
  const gasket = [K.lathe([[Rh - 3.4, Hh - 0.5], [Rh + 0.6, Hh - 0.5], [Rh + 0.6, Hh + 0.6], [Rh - 3.4, Hh + 0.6]], { seg: 48 })];
  const out = { body, lid, gasket, terminals: [], screws: [], xmtr: [], xterm: [] };
  if (ip) {
    // шайба преобразователя на дне головки (вставка проходит в отверстие), клеммы сверху
    out.xmtr.push(K.lathe([[5, hk - 2], [22, hk - 2], [22.5, hk - 1], [22.5, hk + 21], [21.5, hk + 22], [5, hk + 22], [5, hk - 2]], { seg: 40 }));
    out.xterm.push(K.merge(K.around(6, q => K.cyl(2.4, hk + 22, hk + 25, { seg: 12 }).translate(15 * Math.cos(q), 0, 15 * Math.sin(q)))));
  } else {
    out.terminals.push(K.lathe([[5, hk - 2], [Rh * 0.55, hk - 2], [Rh * 0.55, hk + 8], [5, hk + 8], [5, hk - 2]], { seg: 40 }));
    out.screws.push(K.merge(K.around(4, q => K.cyl(2.6, hk + 8, hk + 11, { seg: 12 }).translate(Rh * 0.36 * Math.cos(q + Math.PI / 4), 0, Rh * 0.36 * Math.sin(q + Math.PI / 4)))));
  }
  return out;
}
