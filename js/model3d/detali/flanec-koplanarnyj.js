// Копланарный фланец: блок со скруглёнными рёбрами и сквозными отверстиями (входы «+»/«−», болты), каналы, клапаны.
// Начало — центр нижней грани, верх — y = Hf.
export default function (P, K) {
  const { A, B, C, Hf, bx, bz, rp } = P;
  const s = K.rrect(B, C, 6);
  s.holes.push(K.circle(rp, -A / 2, 0), K.circle(rp, A / 2, 0));
  for (const [x, z] of [[-bx, -bz], [bx, -bz], [-bx, bz], [bx, bz]]) s.holes.push(K.circle(5.6, x, z));
  const body = [K.slab(s, 0, Hf, { b: 1.6 })];
  // фаски под головки болтов и под уплотнения сверху — кольца-«цековки»
  const ring = (r1, r2, y, x, z) => K.move(K.lathe([[r1, 0], [r2, 0], [r2, 0.6], [r1, 0.6]], { seg: 24 }), x, y, z);
  // каналы: вход снизу, вверх к мембране
  const ch = x => K.cyl(rp - 0.4, 0.2, Hf - 0.2, { seg: 20 }).translate(x, 0, 0);
  const gask = x => ring(rp + 3, rp + 7, Hf - 0.6, x, 0);
  // болт: головка снизу, стержень в модуль
  const bolt = (x, z) => K.merge([K.hex(11, -6.5, 0), K.cyl(4.8, 0, Hf + 18, { seg: 14 }), K.cyl(5.6, -6.8, -6.5, { seg: 14 })]).translate(x, 0, z);
  // дренажный клапан: корпус-шестигранник, шток, колпачок
  const drain = sgn => {
    const g = K.merge([K.thread(rp, 1.4, 0, 8, { seg: 18 }), K.hex(12, 8, 16), K.cyl(4, 16, 26, { seg: 16 }), K.lathe([[0, 26], [4.6, 26], [4.6, 29], [3, 30.5], [0, 30.5]], { seg: 16 })]);
    g.rotateZ(sgn < 0 ? Math.PI / 2 : -Math.PI / 2); return g.translate(sgn * (B / 2 - 2), Hf * 0.55, 0);
  };
  return {
    body,
    channels: [{ geo: ch(-A / 2), mat: 'gasH' }, { geo: ch(A / 2), mat: 'gasL' }],
    gaskets: [K.merge([gask(-A / 2), gask(A / 2)])],
    bolts: [K.merge([[-bx, -bz], [bx, -bz], [-bx, bz], [bx, bz]].map(([x, z]) => bolt(x, z)))],
    drains: [K.merge([drain(-1), drain(1)])]
  };
}
