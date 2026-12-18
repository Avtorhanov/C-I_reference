// Скоба: упор вдоль −z от порта (0) до −s, за ним плита W×H толщиной t с четырьмя отверстиями.
export default function (P, K) {
  const { THREE } = K, { W, H, t, s } = P;
  const ws = Math.min(16, W * 0.35), hs = Math.min(H * 0.5, 40);
  const sh = K.rrect(W, H, 4);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sh.holes.push(K.circle(3.5, a * (W / 2 - 8), b * (H / 2 - 8)));
  const pl = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 16 }); pl.translate(0, 0, -s - t);
  const plate = [K.merge([pl, K.rbox(ws, hs, s, 1.5).translate(0, 0, -s / 2)])];
  return { plate };
}
