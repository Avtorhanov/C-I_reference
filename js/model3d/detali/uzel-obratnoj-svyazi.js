// Узел обратной связи: начало — середина площадки NAMUR на раме, x — наружу от рамы, y — вверх, z — вперёд.
// Кронштейн: пластина на площадке (с вырезом под рычаг) и плита под позиционер в плоскости z = zb…zb+5.
// Муфта — на оси штока (x = −dx), штифт поводка смотрит вперёд до плоскости рычага, стрелка — к шкале на левой стойке.
export default function (P, K) {
  const { dx, dyc, W, Hk, zl, zb, ds, Ry, rp, yl } = P;
  const z0 = -14, zt = zb + 5, gapH = 12;
  // пластина на площадке: снизу — до выреза под рычаг (ось рычага на высоте yl), над вырезом — короткая полка
  const yA = -Hk / 2, yB = yl - gapH, yC = yl + gapH, yD = Math.max(yl + gapH + 10, Hk / 2);
  const ribA = K.box(6, yB - yA, zt - z0).translate(3, (yA + yB) / 2, (z0 + zt) / 2);
  const ribB = K.box(6, yD - yC, zt - z0).translate(3, (yC + yD) / 2, (z0 + zt) / 2);
  const plate = K.rbox(W, yD - yA, 5, 2).translate(W / 2, (yA + yD) / 2, zb + 2.5);
  const bolts = K.merge([yA + 8, yB - 8].map(y => K.merge([K.cyl(3, 6, 10, { axis: 'x', seg: 10 }), K.hex(10, 6, 11, { axis: 'x', ch: 0.5 })]).translate(0, y, 0)));
  const bracket = [K.merge([ribA, ribB, plate, bolts])];
  // муфта: две полумуфты с болтами, поводок со штифтом, стрелка
  const rc = ds / 2 + 8, x = -dx;
  const body = K.merge([K.cyl(rc, dyc - 18, dyc + 18, { seg: 24 }), K.box(rc * 2 + 10, 14, 8).translate(0, dyc, 0)]).translate(x, 0, 0);
  const pin = K.cyl(2.5, rc - 2, zl + 3, { axis: 'z', seg: 12 }).translate(x, dyc, 0);
  const xe = -dx - Ry + 10, xs = x - rc + 1, za = rp + 3;   // стрелка: от муфты влево до шкалы на левой стойке (x = −dx − Ry)
  const arm = K.box(xs - xe, 3, 2).translate((xs + xe) / 2, dyc, za);
  const stub = K.box(4, 3, za).translate(xs + 1, dyc, za / 2);
  const ptr = K.box(10, 1.6, 1.6).translate(xe - 5, dyc, za);
  return { bracket, coupling: [K.merge([body, pin, arm, stub, ptr])] };
}
