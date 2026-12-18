// Трубка Бурдона с держателем: оси корпуса манометра (KIN в js/model3d/sim/manometr.js), трубка в плоскости z = zt.
import { KIN, deformable } from '../sim/manometr.js';

// стержень между двумя точками, которые считаются по состоянию стенда: ends(st) → [A, B]
export function rodBetween(K, r, ends, seg = 8) {
  const g = new K.THREE.CylinderGeometry(r, r, 1, seg, 1, false); g.translate(0, 0.5, 0);
  const V = K.THREE.Vector3, A = new V(), B = new V(), d = new V(), u = new V(), w = new V();
  let cur = null;
  const geo = deformable(g, (a, st, o) => {
    if (cur !== st) {
      cur = st; const [p, q] = ends(st); A.set(...p); B.set(...q); d.subVectors(B, A);
      u.set(0, 0, 1).cross(d); if (u.lengthSq() < 1e-9) u.set(1, 0, 0); u.normalize(); w.crossVectors(d, u).normalize();
    }
    o[0] = A.x + d.x * a[1] + u.x * a[0] + w.x * a[2]; o[1] = A.y + d.y * a[1] + u.y * a[0] + w.y * a[2]; o[2] = A.z + d.z * a[1] + u.z * a[0] + w.z * a[2];
  }, 'recompute');
  geo.userData.deform({ f: 0, e: 0 });
  return geo;
}

export default function (P, K) {
  const k = KIN(P.s), s = P.s, sk = k.sock, T = K.THREE;
  // держатель: колодка и шейка к штуцеру
  const block = K.rbox(sk.x1 - sk.x0, sk.y1 - sk.y0, sk.z1 - sk.z0, 1.5 * s).translate(0, (sk.y0 + sk.y1) / 2, (sk.z0 + sk.z1) / 2);
  const neck = P.osevoj ? K.cyl(7 * s, -4 * s, 3 * s, { seg: 32, axis: 'z' }).translate(0, -32 * s, 0) : K.cyl(7 * s, -53 * s, sk.y0, { seg: 32 }).translate(0, 0, k.zt);
  const socket = [K.merge([block, neck])];
  const channel = [P.osevoj ? K.cyl(1.6 * s, -4 * s, k.zt, { seg: 12, axis: 'z' }).translate(0, -32 * s, 0) : K.cyl(1.6 * s, -53 * s, -32 * s, { seg: 12 }).translate(0, 0, k.zt)];
  // трубка: сечение — эллипс (полуоси ar поперёк, az вдоль z), ось — дуга KIN.tube; начало заходит в колодку
  const NU = 72, NV = 16, u0 = -4 * s, pos = [], idx = [], U = [], DR = [], DZ = [];
  for (let i = 0; i <= NU; i++) for (let j = 0; j < NV; j++) {
    const u = u0 + (k.L - u0) * i / NU, a = j / NV * Math.PI * 2;
    U.push(u); DR.push(k.ar * Math.cos(a)); DZ.push(k.az * Math.sin(a)); pos.push(0, 0, 0);
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * NV + j, b = i * NV + (j + 1) % NV, c = a + NV, d = b + NV; idx.push(a, c, b, b, c, d);
  }
  const tg = new T.BufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); tg.setIndex(idx);
  tg.setAttribute('normal', new T.Float32BufferAttribute(pos.slice(), 3)); tg.setAttribute('uv', new T.Float32BufferAttribute(new Array(U.length * 2).fill(0), 2));
  deformable(tg, (a, st, o, n, i) => { const q = k.tube(U[i], st.e || 0); o[0] = q.p[0] + q.n[0] * DR[i]; o[1] = q.p[1] + q.n[1] * DR[i]; o[2] = k.zt + DZ[i]; }, 'recompute');
  tg.userData.deform({ f: 0, e: 0 });
  // наконечник: в осях конца трубки (x — по касательной, y — наружу, z), шарнир тяги — штифт по z
  const tipLocal = K.merge([K.rbox(7 * s, 2 * k.ar + 2.4 * s, 2 * k.az + 1.2 * s, 1 * s).translate(1.5 * s, 0, 0), K.cyl(0.9 * s, -1 * s, 4.5 * s, { seg: 12, axis: 'z' }).translate(3 * s, 0, 0)]);
  deformable(tipLocal, (a, st, o, n) => {
    const q = k.tube(k.L, st.e || 0);
    o[0] = (n ? 0 : q.p[0]) + q.t[0] * a[0] + q.n[0] * a[1]; o[1] = (n ? 0 : q.p[1]) + q.t[1] * a[0] + q.n[1] * a[1]; o[2] = (n ? 0 : k.zt) + a[2];
  });
  tipLocal.userData.deform({ f: 0, e: 0 });
  const link = [rodBetween(K, 0.7 * s, st => [k.tipPin(st.e || 0), k.lever(st.f || 0)])];
  return { socket, tube: [tg], tip: [tipLocal], link, channel };
}
