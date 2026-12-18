// Цилиндрический корпус вдоль +y, разъём сверху.
export default function (P, K) {
  const { D, H } = P, R = D / 2;
  const body = [K.lathe([[0, 0], [17, 0], [17, 4], [R - 2, 6], [R, 8], [R, H - 3], [R - 3, H], [0, H]], { seg: 48 }),
    K.lathe([[R, H * 0.35], [R + 0.8, H * 0.37], [R + 0.8, H * 0.43], [R, H * 0.45]], { seg: 48 })];
  const board = [K.box(R * 1.2, H * 0.6, 1.6).translate(0, H * 0.5, 0)];
  const connector = [K.merge([K.rbox(30, 26, 30, 3).translate(0, H + 13, 0), K.cyl(12, H, H + 3, { seg: 32 })])];
  const pins = [K.merge([[-6, -5], [6, -5], [0, 6]].map(([x, z]) => K.cyl(1.2, H + 18, H + 27, { seg: 8 }).translate(x, 0, z)))];
  return { body, board, connector, pins };
}
