// Трибко-секторный механизм: оси корпуса манометра (KIN в js/model3d/sim/manometr.js); трибка — на оси z через (0, 0).
import { KIN, deformable, rotZ } from '../sim/manometr.js';

export default function (P, K) {
  const k = KIN(P.s), s = P.s, T = K.THREE, [z0, z1, z2, z3] = k.zPl;
  const ext = (shape, za, zb) => { const g = new T.ExtrudeGeometry(shape, { depth: zb - za, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, za); return g; };
  // платы: скруглённый прямоугольник от лапки до трибки
  const plate = () => { const sh = K.rrect(16 * s, 31 * s, 3 * s); sh.holes.push(K.circle(1 * s, 0, 11.5 * s)); return sh; };
  // передняя плата — с окном: видно зацепление сектора и трибки
  const front = plate(); { const w = new T.Path(), x = 4.6 * s, y0 = -13.5 * s + 11.5 * s, y1 = -1.8 * s + 11.5 * s; w.moveTo(-x, y0); w.lineTo(-x, y1); w.lineTo(x, y1); w.lineTo(x, y0); w.lineTo(-x, y0); front.holes.push(w); }
  const pl = [ext(plate(), z0, z1), ext(front, z2, z3)].map(g => g.translate(0, -11.5 * s, 0));
  const pillars = [[-6, -24], [6, -24], [-6, 2], [6, 2]].map(([x, y]) => K.cyl(1.1 * s, z1, z2, { seg: 12, axis: 'z' }).translate(x * s, y * s, 0));
  const foot = K.box(12 * s, 6 * s, z0 - 17 * s).translate(0, -27 * s, (17 * s + z0) / 2);
  const standoffs = [-6, 6].map(x => K.cyl(1.3 * s, z3, k.zDial, { seg: 12, axis: 'z' }).translate(x * s, -20 * s, 0));
  const axle = K.cyl(0.8 * s, z0, z3 + 0.6 * s, { seg: 10, axis: 'z' }).translate(k.Ps[0], k.Ps[1], 0);   // ось сектора
  // волосок: спираль у оси трибки между сектором и передней платой
  const pts = []; for (let i = 0; i <= 90; i++) { const t = i / 90, a = t * Math.PI * 2 * 2.6, r = (1.3 + 4.2 * t) * s; pts.push(new T.Vector3(r * Math.cos(a), r * Math.sin(a), 23.6 * s)); }
  pts.push(new T.Vector3(6 * s, 2 * s, 23.6 * s));
  const hair = K.pipeAlong(pts, 0.16 * s, { bend: 0.5 * s, seg: 5, steps: 140 });
  // сектор: ступица, веер к зубьям (центр зубьев — 69°), хвостовик к углу aL
  const zc = 69, span = 31, pitch = 2 * Math.PI * k.rp / 10 / k.Rs, sh = new T.Shape();
  const P2 = (r, deg) => [k.Ps[0] + r * Math.cos(deg * Math.PI / 180), k.Ps[1] + r * Math.sin(deg * Math.PI / 180)];
  const ri = k.Rs - 0.9 * s, ro = k.Rs + 0.9 * s, nt = Math.floor(2 * span * Math.PI / 180 / pitch);
  // контур против часовой: хвостовик (низ → ушко → верх), веер к зубьям, зубья, ступица снизу
  const e = P2(k.Lr, k.aL), nx = -Math.sin(k.aL * Math.PI / 180) * 1.4 * s, ny = Math.cos(k.aL * Math.PI / 180) * 1.4 * s;
  sh.moveTo(...P2(2.8 * s, k.aL - 30));
  sh.lineTo(e[0] - nx, e[1] - ny);
  sh.absarc(e[0], e[1], 1.4 * s, (k.aL - 90) * Math.PI / 180, (k.aL + 90) * Math.PI / 180, false);
  sh.lineTo(...P2(2.8 * s, k.aL + 30));
  sh.lineTo(...P2(ri, zc - span));
  for (let i = 0; i < nt; i++) {
    const a = zc - span + (i + 0.5) * (2 * span / nt), w = pitch * 180 / Math.PI * 0.22;
    sh.lineTo(...P2(ri, a - w * 1.6)); sh.lineTo(...P2(ro, a - w * 0.7)); sh.lineTo(...P2(ro, a + w * 0.7)); sh.lineTo(...P2(ri, a + w * 1.6));
  }
  sh.lineTo(...P2(ri, zc + span));
  sh.lineTo(...P2(3 * s, zc + span + 30));
  sh.absarc(k.Ps[0], k.Ps[1], 3 * s, (zc + span + 30) * Math.PI / 180, (k.aL - 30 + 360) * Math.PI / 180, false);
  sh.holes.push(K.circle(0.8 * s, k.Ps[0], k.Ps[1]));
  const zs = k.zL - 0.5 * s, sector = K.merge([ext(sh, zs, zs + 1 * s), K.cyl(0.7 * s, zs - 0.5 * s, zs + 1.5 * s, { seg: 8, axis: 'z' }).translate(e[0], e[1], 0)]);
  deformable(sector, (a, st, o, n) => rotZ(a, k.Ps, k.sectorDeg(st.f || 0), o, n));
  sector.userData.deform({ f: 0, e: 0 });
  // трибка: 10 зубьев, ось до ступицы стрелки
  const g = new T.Shape(), Z = 10, ro2 = k.rp + 0.8 * s, ri2 = k.rp - 0.8 * s;
  for (let i = 0; i < Z; i++) {
    const a = i / Z * Math.PI * 2, w = Math.PI / Z;
    const pt = (r, b) => [r * Math.cos(b), r * Math.sin(b)];
    if (!i) g.moveTo(...pt(ri2, a - w * 0.5)); else g.lineTo(...pt(ri2, a - w * 0.5));
    g.lineTo(...pt(ro2, a - w * 0.25)); g.lineTo(...pt(ro2, a + w * 0.25)); g.lineTo(...pt(ri2, a + w * 0.5));
  }
  const pin = K.merge([ext(g, k.zL - 1 * s, k.zL + 1 * s), K.cyl(0.6 * s, z0, k.zDial + 2.6 * s, { seg: 10, axis: 'z' })]);
  deformable(pin, (a, st, o, n) => rotZ(a, [0, 0], k.needleDeg(st.f || 0), o, n));
  pin.userData.deform({ f: 0, e: 0 });
  return { plates: [K.merge([...pl, ...pillars, foot, ...standoffs, axle])], sector: [sector], pinion: [pin], hairspring: [hair] };
}
