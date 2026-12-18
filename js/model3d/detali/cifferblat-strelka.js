// Циферблат и стрелка: оси корпуса манометра (KIN в js/model3d/sim/manometr.js); центр шкалы — ось z.
import { KIN, deformable, rotZ } from '../sim/manometr.js';

export default function (P, K) {
  const k = KIN(P.s), s = P.s, T = K.THREE, z = k.zDial;
  const plate = K.cyl(k.Rd, z, z + 1 * s, { seg: 72, axis: 'z' });
  const face = new T.CircleGeometry(k.Rd - 0.4 * s, 72).translate(0, 0, z + 1.02 * s);
  // стрелка: клин от ступицы к началу шкалы (угол th0) и хвост; ступица на оси трибки
  const th = k.th0 * Math.PI / 180, L = 39 * s, tail = 9 * s, sh = new T.Shape();
  const pt = (along, side) => [along * Math.cos(th) - side * Math.sin(th), along * Math.sin(th) + side * Math.cos(th)];
  sh.moveTo(...pt(-tail, -1.6 * s)); sh.lineTo(...pt(0, -1.4 * s)); sh.lineTo(...pt(L, -0.35 * s)); sh.lineTo(...pt(L + 1.2 * s, 0)); sh.lineTo(...pt(L, 0.35 * s)); sh.lineTo(...pt(0, 1.4 * s)); sh.lineTo(...pt(-tail, 1.6 * s));
  const blade = new T.ExtrudeGeometry(sh, { depth: 0.6 * s, bevelEnabled: false }); blade.translate(0, 0, z + 2.4 * s);
  const hub = K.lathe([[0, z + 1.3 * s], [2.4 * s, z + 1.3 * s], [2.4 * s, z + 3.2 * s], [1.6 * s, z + 3.8 * s], [0, z + 3.8 * s]], { seg: 24, axis: 'z' });
  const needle = K.merge([blade, hub]);
  deformable(needle, (a, st, o, n) => rotZ(a, [0, 0], k.needleDeg(st.f || 0), o, n));
  needle.userData.deform({ f: 0, e: 0 });
  // упорный штифт — чуть ниже начала шкалы
  const ts = (k.th0 + 7) * Math.PI / 180, rs = 30 * s;
  const stop = K.cyl(0.8 * s, z + 1 * s, z + 3.2 * s, { seg: 10, axis: 'z' }).translate(rs * Math.cos(ts), rs * Math.sin(ts), 0);
  const fmtKl = String(P.kl || '');
  return {
    dial: [plate, { geo: face, mat: 'label', dial: { lo: P.lo, hi: P.hi, unit: P.ed, cls: fmtKl, title: P.title, sweep: k.sweep } }],
    needle: [needle], stop: [stop]
  };
}
