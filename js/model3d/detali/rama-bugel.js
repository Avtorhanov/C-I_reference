// Рама: начало — низ нижнего кольца на оси штока, стойки в плоскости x (справа площадка NAMUR, слева шкала хода).
export default function (P, K) {
  const { Hy, Ry, rp, Rs, rb, Rtop, yN, ysc, h } = P;
  const ring = K.lathe([[rb, 0], [Rs, 0], [Rs, 20], [rb, 20], [rb, 0]], { seg: 48 });
  const top = K.lathe([[10, Hy - 16], [Rtop, Hy - 16], [Rtop, Hy], [10, Hy], [10, Hy - 16]], { seg: 48 });
  // перемычки к стойкам снизу и сверху
  const bridge = (y0, y1) => K.merge([-1, 1].map(s => K.rbox(Ry - rb + 6, y1 - y0, rp * 2, 3).translate(s * (rb + (Ry - rb + 6) / 2 - 3), (y0 + y1) / 2, 0)));
  const posts = K.merge([-1, 1].map(s => K.cyl(rp, 6, Hy - 6, { seg: 24 }).translate(s * Ry, 0, 0)));
  const rib = K.rbox(6, 60, 26, 1.5).translate(Ry + rp + 2, yN, 0);
  const yoke = [K.merge([ring, top, bridge(0, 16), bridge(Hy - 16, Hy), posts, rib])];
  const nut = [K.hex(Rs * 1.9, 20, 30).translate(0, 0, 0)];
  // шкала на передней стороне левой стойки: пластина и риски 0, 25, 50, 75, 100 %
  const L = h + 16, sc = [K.rbox(16, L, 1.6, 0.6).translate(-Ry, ysc, rp + 0.8)];
  for (let i = 0; i <= 4; i++) sc.push(K.box(i % 2 ? 5 : 8, 0.8, 0.6).translate(-Ry + 2, ysc - h / 2 + h * i / 4, rp + 1.9));
  return { yoke, nut, scale: [K.merge(sc)] };
}
