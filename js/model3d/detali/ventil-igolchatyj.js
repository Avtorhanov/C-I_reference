// Вентиль: корпус в центре, вход снизу, выход сверху, шток с рукояткой вперёд (+z).
export default function (P, K) {
  const { W, H, D, nippel } = P;
  const body = K.merge([K.rbox(W, H, D, 3, 2), K.hex(22, D / 2, D / 2 + 9, { axis: 'z' }), K.cyl(4, D / 2 + 9, D / 2 + 22, { axis: 'z', seg: 14 })]);
  const handle = K.merge([K.cyl(6, D / 2 + 18, D / 2 + 25, { axis: 'z', seg: 16 }), K.cyl(3, -20, 20, { axis: 'y', seg: 12 }).translate(0, 0, D / 2 + 22)]);
  const nip = nippel ? [K.thread(10.67, 25.4 / 14, H / 2, H / 2 + 14, { seg: 28 })] : [];
  return { body: [body].concat(nip), channel: [K.cyl(3, -H / 2, H / 2, { seg: 12 })], handle: [handle] };
}
