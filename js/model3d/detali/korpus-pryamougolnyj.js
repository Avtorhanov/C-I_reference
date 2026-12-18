// Прямоугольный корпус: горловина вдоль +y от 0, корпус — центр на высоте hy, лицом по +z, вводы слева (−x).
export default function (P, K) {
  const { a, b, c, Hn, ind, ng, hy, rv, yg, zg } = P;
  const body = [K.rbox(a, b, c - 14, 10, 3).translate(0, hy, -7),
    K.lathe([[0, 0], [17, 0], [17, 3], [19, 5], [19, Hn + 4], [0, Hn + 4]], { seg: 32 })];
  for (let k = 0; k < Math.max(1, Math.min(3, Math.round(ng))); k++)
    body.push(K.lathe([[rv + 0.4, a / 2 - 4], [15, a / 2 - 4], [15, a / 2 + 4], [13.5, a / 2 + 6], [rv + 0.4, a / 2 + 6], [rv + 0.4, a / 2 - 4]], { axis: 'x', seg: 32 }).rotateY(Math.PI).translate(0, yg(k), zg));
  // крышка: рамка с окном (или глухая), выдавлена по +z
  const sh = K.rrect(a, b, 10);
  const ww = a * 0.56, wh = b * 0.56, wy = b * 0.05;
  if (ind) sh.holes.push(new K.THREE.Path(K.rrect(ww, wh, 6).getPoints().map(p => new K.THREE.Vector2(p.x, p.y + wy))));
  const lid = K.slab(sh, 0, 14, { b: 1.5, curve: 8 }).rotateX(Math.PI / 2).translate(0, hy, c / 2 - 14);
  const glass = ind ? [K.box(ww, wh, 1.5).translate(0, hy + wy, c / 2 - 3.5)] : [];
  const board = [K.box(a * 0.52, b * 0.52, 2.4).translate(0, hy + wy, c / 2 - 12.8)];   // в окне крышки, перед корпусом
  const terminals = [K.rbox(a * 0.6, b * 0.35, 12, 2).translate(0, hy, -c / 2 + 14)];
  return { body, cover_front: [lid], glass, board, terminals };
}
