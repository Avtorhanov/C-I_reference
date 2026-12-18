// Позиционер: начало — середина задней стенки, z — вперёд (к крышке), y — вверх. Рычаг — за задней стенкой (z = −zl).
export default function (P, K) {
  const { w, hh, d, px, zl, Ll, rv, yg, xg, zf } = P;
  const housing = [K.merge([
    K.rbox(w, hh, zf, 6, 3).translate(0, 0, zf / 2),
    K.cyl(rv + 4, w / 2 - 2, w / 2 + 4, { axis: 'x', seg: 24 }).translate(0, -hh * 0.12, zf / 2),       // прилив под ввод
  ])];
  const cover_front = [K.rbox(w - 6, hh * 0.64, d - zf, 5, 3).translate(0, hh * 0.16, zf + (d - zf) / 2)];
  // манометры на передней стенке корпуса (ниже крышки)
  const dial = x => K.merge([K.cyl(15, zf, zf + 9, { axis: 'z', seg: 32 }), K.cyl(13, zf + 9, zf + 9.6, { axis: 'z', seg: 32 })]).translate(x, yg, 0);
  const face = x => K.cyl(12.6, zf + 8.2, zf + 8.6, { axis: 'z', seg: 32 }).translate(x, yg, 0);
  const gauges = [K.merge([dial(-xg), dial(xg)]), { geo: K.merge([face(-xg), face(xg)]), mat: 'label' }];
  const needle = x => K.merge([K.box(1.4, 10, 0.6).translate(0, 5, 0), K.cyl(1.6, -0.4, 0.8, { axis: 'z', seg: 10 })]).translate(x, yg, zf + 9.2);
  const fit = x => K.merge([K.hex(12, -hh / 2 - 8, -hh / 2, {}), K.cyl(4, -hh / 2 - 12, -hh / 2 - 8, { seg: 12 })]).translate(x, 0, zf * 0.45);
  // рычаг: вал из задней стенки, плоская планка с пазом влево до штифта муфты
  const lever = [K.merge([
    K.cyl(4, -zl - 1.5, 0, { axis: 'z', seg: 16 }).translate(px, 0, 0),
    K.rbox(Ll, 9, 3, 1.2).translate(px - Ll / 2 + 6, 0, -zl),
    K.cyl(7, -zl - 2.5, -zl + 2.5, { axis: 'z', seg: 18 }).translate(px, 0, 0)
  ])];
  const board = [K.box(w * 0.78, hh * 0.5, 2).translate(0, hh * 0.14, zf - 8)];
  const ip = [K.merge([K.cyl(11, zf * 0.2, zf * 0.7, { axis: 'z', seg: 20 }), K.box(18, 10, zf * 0.5).translate(0, -14, zf * 0.45)]).translate(-w * 0.22, -hh * 0.22, 0)];
  const relay = [K.rbox(w * 0.36, hh * 0.18, zf * 0.6, 2).translate(w * 0.18, -hh * 0.27, zf * 0.4)];
  return { housing, cover_front, board, ip, relay, gauges, ndlOut: [needle(-xg)], ndlSup: [needle(xg)], fittings: [K.merge([fit(-w * 0.24), fit(w * 0.24)])], lever };
}
