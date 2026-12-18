// Сильфон на основании: оси корпуса манометра (KIN в js/model3d/sim/manometr.js); ось сильфона — y, x = bx, z = zt.
import { KIN, deformable } from '../sim/manometr.js';
import { rodBetween } from './trubka-burdona.js';

export default function (P, K) {
  const k = KIN(P.s), s = P.s, sk = k.sock, n = Math.max(3, Math.round(P.n));
  const block = K.rbox(sk.x1 - sk.x0, sk.y1 - sk.y0, sk.z1 - sk.z0, 1.5 * s).translate(0, (sk.y0 + sk.y1) / 2, (sk.z0 + sk.z1) / 2);
  // кронштейн сильфона: вправо от колодки, не выходит за корпус
  const ax0 = sk.x1 - 4 * s, ax1 = k.bx + k.br + 1.5 * s, ay0 = k.by0 - 3 * s;
  const arm = K.rbox(ax1 - ax0, k.by0 - ay0, 12 * s, 1.2 * s).translate((ax0 + ax1) / 2, (ay0 + k.by0) / 2, k.zt);
  const neck = P.osevoj ? K.cyl(7 * s, -4 * s, 3 * s, { seg: 32, axis: 'z' }).translate(0, -32 * s, 0) : K.cyl(7 * s, -53 * s, sk.y0, { seg: 32 }).translate(0, 0, k.zt);
  const ring = K.cyl(k.br + 0.6 * s, k.by0 - 0.01 * s, k.by0 + 1.2 * s, { seg: 32 }).translate(k.bx, 0, k.zt);   // фланец под сильфон
  const channel = [K.merge([
    P.osevoj ? K.cyl(1.6 * s, -4 * s, k.zt, { seg: 12, axis: 'z' }).translate(0, -32 * s, 0) : K.cyl(1.6 * s, -53 * s, -36.5 * s, { seg: 12 }).translate(0, 0, k.zt),
    K.cyl(1.4 * s, 0, k.bx, { seg: 10, axis: 'x' }).translate(0, -36.5 * s, k.zt),
    K.cyl(1.4 * s, -36.5 * s, k.by0 + 1.2 * s, { seg: 10 }).translate(k.bx, 0, k.zt)
  ])];
  // сильфон: гофры по профилю, от by0 + 1,2 до by1; растягивается вверх (верх → bellowsTop(e))
  const y0 = k.by0 + 1.2 * s, y1 = k.by1, h = y1 - y0, pr = [[k.br - 1.6 * s, y0]];
  for (let i = 0; i < n; i++) { const a = y0 + h * i / n; pr.push([k.br, a + h * 0.25 / n], [k.br, a + h * 0.45 / n], [k.br - 1.6 * s, a + h * 0.75 / n]); }
  pr.push([k.br - 1.6 * s, y1]);
  const bel = K.lathe(pr, { seg: 32 }).translate(k.bx, 0, k.zt);
  deformable(bel, (a, st, o, nn) => { const H = k.bellowsTop(st.e || 0) - y0; o[0] = a[0]; o[2] = a[2]; o[1] = nn ? a[1] : y0 + (a[1] - y0) * H / h; }, 'recompute');
  bel.userData.deform({ f: 0, e: 0 });
  // донышко и шток со штифтом тяги
  const st0 = K.merge([
    K.cyl(k.br - 1 * s, y1, y1 + 1.2 * s, { seg: 32 }).translate(k.bx, 0, k.zt),
    K.cyl(1.2 * s, y1 + 1.2 * s, y1 + k.stem, { seg: 12 }).translate(k.bx, 0, k.zt),
    K.cyl(0.9 * s, k.zt - 1.5 * s, k.zt + 2 * s, { seg: 10, axis: 'z' }).translate(k.bx, y1 + k.stem, 0)
  ]);
  deformable(st0, (a, st, o, nn) => { o[0] = a[0]; o[2] = a[2]; o[1] = a[1] + (nn ? 0 : k.btr * (st.e || 0)); });
  st0.userData.deform({ f: 0, e: 0 });
  const link = [rodBetween(K, 0.7 * s, st => [k.stemPin(st.e || 0), k.lever(st.f || 0)])];
  return { base: [K.merge([block, arm, neck, ring])], bellows: [bel], stem: [st0], link, channel };
}
