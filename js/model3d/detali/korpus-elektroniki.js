// Двухкамерный корпус: ось корпуса — z на высоте hy, горловина снизу (начало — её низ).
export default function (P, K) {
  const { Dh, Lh, ind, zc, R, hy, rv, zp } = P, L2 = Lh / 2;
  const at = g => g.translate(0, hy, 0);
  const body = [
    // бочка — полая, стенка 3,5 мм, фаски на торцах, два пояска
    at(K.lathe([[R - 3.5, -L2], [R - 1, -L2], [R, -L2 + 1.5], [R, L2 - 1.5], [R - 1, L2], [R - 3.5, L2], [R - 3.5, -L2]], { axis: 'z', seg: 64 })),
    at(K.lathe([[R, -L2 + 8], [R + 1, -L2 + 9], [R + 1, -L2 + 11], [R, -L2 + 12]], { axis: 'z', seg: 64 })),
    at(K.lathe([[R, L2 - 12], [R + 1, L2 - 11], [R + 1, L2 - 9], [R, L2 - 8]], { axis: 'z', seg: 64 })),
    // перегородка между отсеками — с окном под провода (в разрезе видна клеммная колодка)
    at(K.lathe([[R - 15, zp - 1.5], [R - 3.5, zp - 1.5], [R - 3.5, zp + 1.5], [R - 15, zp + 1.5], [R - 15, zp - 1.5]], { axis: 'z', seg: 48 })),
    // горловина с плавным переходом в бочку
    K.lathe([[0, 0], [17, 0], [17, 3], [19, 5], [19, hy - R * 0.9], [24, hy - R * 0.8], [30, hy - R * 0.62], [0, hy - R * 0.62]], { seg: 40 })
  ];
  // приливы под вводы: кольцо с резьбовым отверстием
  for (const s of [-1, 1]) {
    const b = K.lathe([[rv + 0.4, R - 9], [15, R - 9], [15, R + 4], [13.5, R + 6], [rv + 0.4, R + 6], [rv + 0.4, R - 9]], { axis: 'x', seg: 36 });
    if (s < 0) b.rotateY(Math.PI);
    body.push(b.translate(0, hy, zc));
  }
  // третий прилив слева ниже оси (vvod3 = 1; по умолчанию его нет — корпус прежний)
  if (P.vvod3) body.push(K.lathe([[rv + 0.4, R * 0.7], [15, R * 0.7], [15, R + 4], [13.5, R + 6], [rv + 0.4, R + 6], [rv + 0.4, R * 0.7]], { axis: 'x', seg: 36 }).rotateY(Math.PI).translate(0, hy - R * 0.42, zc));
  // площадка под табличку
  body.push(K.rbox(40, 6, 30, 2).translate(0, hy + R - 3, 0));
  // крышки
  const ri = ind ? R - 13 : 0;
  const cf = [at(K.lathe([[ri, 0], [R + 3, 0], [R + 3, 13], [R + 1.5, 16], [ri ? R - 9 : 0, 18], [ri, 18]], { axis: 'z', seg: 64 }).translate(0, 0, L2))];
  for (let i = 0; i < 2; i++) cf.push(at(K.box(7, 4, 9).translate(0, 0, 0)).translate(0, (i ? -1 : 1) * (R + 3.5), L2 + 6));   // упоры под ключ
  const glass = ind ? [at(K.cyl(ri + 0.5, L2 + 15, L2 + 16.5, { axis: 'z', seg: 48 }))] : [];
  const cb = [at(K.lathe([[0, 0], [R + 3, 0], [R + 3, -13], [R + 1.5, -16], [R - 8, -19], [0, -19]], { axis: 'z', seg: 64 }).translate(0, 0, -L2))];
  cb.push(at(K.hex(18, 0, 4, { axis: 'z' }).translate(0, 0, -L2 - 23)));
  const orings = [at(K.lathe([[R - 0.2, L2 - 0.5], [R + 2.6, L2 - 0.5], [R + 2.6, L2 + 1], [R - 0.2, L2 + 1]], { axis: 'z', seg: 48 })),
    at(K.lathe([[R - 0.2, -L2 - 1], [R + 2.6, -L2 - 1], [R + 2.6, -L2 + 0.5], [R - 0.2, -L2 + 0.5]], { axis: 'z', seg: 48 }))];
  // плата с микросхемами и клеммная колодка
  const zb = L2 - 16;
  const board = [at(K.cyl(R - 8, zb - 1.2, zb + 1.2, { axis: 'z', seg: 48 }))];
  const chips = [at(K.merge([K.box(Dh * 0.18, Dh * 0.1, 2).translate(-Dh * 0.12, -Dh * 0.25, zb + 2),
    K.box(Dh * 0.1, Dh * 0.08, 2).translate(Dh * 0.17, -Dh * 0.25, zb + 2), K.box(Dh * 0.5, 4, 3).translate(0, Dh * 0.3, zb + 2.5)]))];
  const zt = -L2 + 12;
  const terminals = [at(K.rbox(Dh * 0.62, Dh * 0.42, 12, 2).translate(0, 0, zt))];
  const screws = [at(K.merge([-18, 0, 18].map(x => K.cyl(3.2, 0, 3, { axis: 'z', seg: 14 }).translate(x, 0, zt - 9))))];
  return { body, cover_front: cf, glass, cover_back: cb, orings, board, chips, terminals, screws };
}
