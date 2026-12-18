// Стойка вдоль +y от площадки обечайки (0) до фланца (H).
export default function (P, K) {
  const { H, r, a } = P, s = a / 2 - 9;
  const stand = [K.lathe([[0, 0], [r + 4, 0], [r + 4, 2], [r, 6], [r, H - 10], [0, H - 10]], { seg: 40 })];
  const plate = [K.rbox(a, 10, a, 4, 2).translate(0, H - 5, 0)];
  const screws = [K.merge([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => K.lathe([[0, 0], [5, 0], [5, 3], [4.2, 4], [0, 4]], { seg: 16 }).translate(x * s, H, z * s)))];
  const wires = [K.merge([-6, 0, 6].map(x => K.cyl(1.6, 2, H - 2, { seg: 8 }).translate(x, 0, 0)))];
  return { stand, plate, screws, wires };
}
