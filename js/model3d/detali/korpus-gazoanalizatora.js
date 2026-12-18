// Корпус газоанализатора. Начало — центр корпуса; вид 0 — ось корпуса z (окно спереди, +z), вид 1 — ось y (окно сверху),
// вид 2 — коробка с окном спереди. Снизу — ввод сенсора (переходник) до y = yb0 − 14.
export default function (P, K) {
  const { THREE } = K, { vid, Dk, Gk, Hh, Ds, ng, lugs, stop, mag, rk, dep, zf, hb, hcv, yb0, GL, rv, zd, yd } = P;
  const out = { body: [], bosses: [], pad: [], lugs: [], neck: [], cover: [], ribs: [], glass: [], stopscrew: [], holder: [], electronics: [], leds: [], magzones: [] };
  // плоская фигура в XY, вытянутая по z от z0 до z1
  const exZ = (shape, z0, z1) => { const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 24 }); g.translate(0, 0, z0); return g; };
  // прилив с резьбовым отверстием: кольцо вдоль направления d от L0 до L
  const yAxis = new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < Math.min(3, Math.max(1, Math.round(ng))); k++) {
    const g = GL[k], R0 = vid == 2 ? 13 : 15;
    const b = K.lathe([[rv + 0.4, g.L0], [R0, g.L0], [R0, g.L - 2], [R0 - 1.5, g.L], [rv + 0.4, g.L], [rv + 0.4, g.L0]], { seg: 36 });
    b.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(yAxis, new THREE.Vector3(g.dx, g.dy, g.dz)));
    out.bosses.push(b.translate(g.cx, g.cy, g.cz));
  }
  // ввод сенсора: у круглого корпуса уходит внутрь, чтобы не было щели под изогнутым дном
  out.neck.push(K.merge([K.cyl(Ds / 2 - 2, yb0 - 14, yb0 + (vid == 0 ? 14 : 2), { seg: 40 }),
    K.lathe([[Ds / 2 - 2, yb0 - 6], [Ds / 2 + 1, yb0 - 5], [Ds / 2 + 1, yb0 - 1], [Ds / 2 - 2, yb0]], { seg: 40 })]));
  const ledAt = (x, y, z, axis) => K.cyl(3, 0, 2, { axis, seg: 16 }).translate(x, y, z);
  if (vid == 0) {
    out.body.push(K.lathe([[0, -dep / 2], [rk - 5, -dep / 2], [rk, -dep / 2 + 5], [rk, zf], [0, zf]], { axis: 'z', seg: 72 }));
    out.pad.push(K.rbox(Dk * 0.36 + 6, 8, 26, 2).translate(0, rk - 2, 0));
    if (lugs) for (const s of [-1, 1]) {
      const sh = new THREE.Shape(), x0 = rk * 0.75, x1 = rk + 7, h = 8;
      sh.moveTo(x0, -h); sh.lineTo(x1, -h); sh.absarc(x1, 0, h, -Math.PI / 2, Math.PI / 2, false); sh.lineTo(x0, h); sh.lineTo(x0, -h);
      sh.holes.push(K.circle(3.5, x1, 0));
      const g = exZ(sh, -dep / 2 + 1, -dep / 2 + 9); g.translate(0, -rk * 0.5, 0); if (s < 0) g.rotateY(Math.PI);
      if (s < 0) g.translate(0, 0, -dep + 10);   // после поворота вернуть к задней стенке
      out.lugs.push(g);
    }
    out.cover.push(K.lathe([[rk - 15, 0], [rk + 3, 0], [rk + 3, 13], [rk, 17], [rk - 13, 17], [rk - 15, 15], [rk - 15, 0]], { axis: 'z', seg: 72 }).translate(0, 0, zf));
    out.ribs.push(K.merge(K.around(12, a => K.turn(K.rbox(6, 9, 12, 1.2), 'z', a * 180 / Math.PI).translate((rk + 4) * Math.cos(a), (rk + 4) * Math.sin(a), zf + 7), Math.PI / 12)));
    out.glass.push(K.cyl(rk - 15, zf + 14.5, zf + 16, { axis: 'z', seg: 56 }));
    if (stop) out.stopscrew.push(K.merge([K.cyl(3, zf + 3, zf + 10, { axis: 'z', seg: 16 }), K.hex(5, zf + 10, zf + 11.5, { axis: 'z' })]).translate(rk * 0.62, -rk * 0.78, 0));
    out.electronics.push(K.merge([K.cyl(rk - 16, zf - 14, zf + 4, { axis: 'z', seg: 48 }), K.box(Dk * 0.3, 6, 3).translate(0, -Dk * 0.32, zf - 16)]));
    out.leds.push(K.merge([0, 1, 2].map(k => ledAt((k - 1) * 12, rk * 0.42, zf + 4, 'z'))));
    if (mag) out.magzones.push(K.merge([0, 1, 2].map(k => K.cyl(3.2, zf + 4, zf + 5, { axis: 'z', seg: 20 }).translate((k - 1) * 16, -Dk * 0.2, 0))));
  } else if (vid == 1) {
    out.body.push(K.lathe([[0, -hb], [rk - 7, -hb], [rk, -hb + 8], [rk, 0], [0, 0]], { seg: 72 }));
    out.pad.push(K.rbox(Dk * 0.36 + 6, 26, 8, 2).translate(0, -hb * 0.55, rk - 2));
    out.cover.push(K.lathe([[rk + 3, 0], [rk + 3, hcv - 7], [rk - 2, hcv], [rk - 15, hcv], [rk - 15, hcv - 3], [rk - 1, hcv - 3], [rk - 1, 0]], { seg: 72 }));
    out.ribs.push(K.merge(K.around(10, a => K.turn(K.rbox(6, hcv * 0.6, 8, 1.2), 'y', -a * 180 / Math.PI).translate((rk + 4) * Math.cos(a), hcv * 0.42, (rk + 4) * Math.sin(a)))));
    out.glass.push(K.cyl(rk - 15, hcv - 2.25, hcv - 0.75, { seg: 56 }));
    out.holder.push(K.lathe([[rk - 12, 0], [rk - 3, 0], [rk - 3, 10], [rk - 12, 10], [rk - 12, 0]], { seg: 56 }));
    out.electronics.push(K.cyl(rk - 16, 2, hcv - 12, { seg: 48 }));
    out.leds.push(K.merge([0, 1, 2].map(k => ledAt((k - 1) * 12, hcv - 12, -Dk * 0.17, 'y'))));
  } else {
    out.body.push(K.rbox(Dk, Hh, Gk, 12, 3));
    if (lugs) out.lugs.push(K.merge([-1, 1].map(s => {
      const sh = K.rrect(22, 14, 4); sh.holes.push(K.circle(3.5, s * 4, 0));
      return exZ(sh, -Gk / 2 + 1, -Gk / 2 + 7).translate(s * (Dk / 2 + 7), Hh / 2 - 12, 0);
    })));
    const fr = K.rrect(Dk + 4, Hh + 4, 13), wy = Hh * 0.12, ww = Dk * 0.62, wh = Hh * 0.36;
    const hole = new THREE.Path(); hole.moveTo(-ww / 2, wy - wh / 2); hole.lineTo(-ww / 2, wy + wh / 2); hole.lineTo(ww / 2, wy + wh / 2); hole.lineTo(ww / 2, wy - wh / 2); hole.lineTo(-ww / 2, wy - wh / 2);
    fr.holes.push(hole);
    out.cover.push(exZ(fr, Gk / 2, Gk / 2 + 10));
    out.ribs.push(K.merge([-1, 1].map(s => K.rbox(6, Hh * 0.5, 4, 1).translate(s * (Dk / 2 - 6), 0, Gk / 2 + 12))));   // приливы под винты крышки
    out.glass.push(K.box(ww, wh, 1.5).translate(0, wy, Gk / 2 + 8.5));
    out.electronics.push(K.box(Dk - 24, Hh - 30, 8).translate(0, 0, Gk / 2 - 10));
    out.leds.push(K.merge([0, 1, 2].map(k => ledAt((k - 1) * 12, Hh * 0.27, Gk / 2, 'z'))));
    if (mag) out.magzones.push(K.merge([0, 1, 2].map(k => K.cyl(3.2, Gk / 2, Gk / 2 + 1, { axis: 'z', seg: 20 }).translate((k - 1) * 16, -Hh * 0.02, 0))));
  }
  return out;
}
