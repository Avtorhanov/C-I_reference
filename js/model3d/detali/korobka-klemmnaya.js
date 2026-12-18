// Клеммная коробка вдоль +y: горловина от 0, коробка над ней, крышка сверху; ввод — по +x.
export default function (P, K) {
  const { w, h, d, Hn, yc } = P;
  // ввод — в плоскую боковую стенку (x = w/2), резьбовое отверстие закрыто вводом
  const box = [K.rbox(w, h, d, 8, 2).translate(0, yc, 0)];
  const lid = [K.rbox(w + 4, 10, d + 4, 4, 2).translate(0, Hn + h + 5, 0),
    K.merge([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => K.cyl(3.2, Hn + h + 10, Hn + h + 12, { seg: 12 }).translate(x * (w / 2 - 8), 0, z * (d / 2 - 8))))];
  const neck = [K.lathe([[0, 0], [22, 0], [22, 2], [18, 5], [18, Hn + 4], [0, Hn + 4]], { seg: 32 })];
  const terminals = [K.rbox(w * 0.6, 14, d * 0.4, 2).translate(0, Hn + 12, 0)];
  return { box, lid, neck, terminals };
}
