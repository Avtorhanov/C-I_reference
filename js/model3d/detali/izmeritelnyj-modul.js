// Измерительный модуль вдоль −y: верх (0) — к вводу корпуса, низ (−H) — к крышке с фильтром.
// Внутренние элементы стоят за плоскостью z = 0 (передняя половина модуля и сенсора снята).
export default function (P, K) {
  const { THREE } = K, { D, H, sensor, rs, yc, ylamp, ybead } = P, R = D / 2;
  const out = { body: [], sensor: [], sensor_top: [], cuvette: [], irlamp: [], det_meas: [], det_ref: [], ray: [], bead: [], bead_ref: [], posts: [], ecell: [], electrodes: [], uvlamp: [], pid_el: [] };
  // седло: стакан со стенкой 4 мм, дно-седло сверху, поясок и фаска внизу
  out.body.push(K.lathe([[0, 0], [R - 1, 0], [R, -1], [R, -H + 1.5], [R - 1.5, -H], [R - 4, -H], [R - 4, -2.5], [0, -2.5]], { seg: 56 }));
  out.body.push(K.lathe([[R, -H * 0.3], [R + 1.2, -H * 0.3 - 1.2], [R + 1.2, -H * 0.3 - 5], [R, -H * 0.3 - 6.2]], { seg: 56 }));
  // корпус сенсора: тонкая обечайка и крышка
  out.sensor.push(K.lathe([[rs - 2, -H * 0.82], [rs, -H * 0.82], [rs, -H * 0.06 - 3], [rs - 2, -H * 0.06 - 3], [rs - 2, -H * 0.82]], { seg: 48 }));
  out.sensor_top.push(K.cyl(rs, -H * 0.06 - 3, -H * 0.06, { seg: 48 }));
  const sph = (r, x, y, z) => new THREE.SphereGeometry(r, 16, 12).translate(x, y, z);
  if (sensor == 0) {
    out.cuvette.push(K.cyl(rs - 5, yc - H * 0.25, yc + H * 0.25, { seg: 40, open: true }));
    out.irlamp.push(K.merge([sph(3.5, -rs * 0.55, ylamp, -4), K.cyl(1.6, ylamp - 7, ylamp - 3, { seg: 12 }).translate(-rs * 0.55, 0, -4)]));
    out.det_meas.push(K.rbox(7, 6, 4, 0.8).translate(rs * 0.55, ylamp + 4, -4));
    out.det_ref.push(K.rbox(7, 6, 4, 0.8).translate(rs * 0.55, ylamp - 4, -4));
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-rs * 0.55, ylamp, -5), new THREE.Vector3(0, yc + H * 0.2, -9), new THREE.Vector3(rs * 0.55, ylamp, -5)], false, 'centripetal', 0.2);
    out.ray.push(new THREE.TubeGeometry(curve, 32, 1.4, 8, false));
  } else if (sensor == 1) {
    out.bead.push(sph(3.6, -rs * 0.4, ybead, -4));
    out.bead_ref.push(sph(3.6, rs * 0.4, ybead, -4));
    out.posts.push(K.merge([-1, 1].flatMap(s => [-1.6, 1.6].map(dx => K.cyl(0.6, ybead, ybead + 12, { seg: 8 }).translate(s * rs * 0.4 + dx, 0, -4)))));
  } else if (sensor == 2) {
    out.ecell.push(K.cyl(rs - 4, yc - H * 0.21, yc + H * 0.21, { seg: 40 }));
    out.electrodes.push(K.merge([-0.14, 0, 0.14].map(f => K.cyl(rs - 6, yc + f * H - 0.8, yc + f * H + 0.8, { seg: 40 }))));
  } else {
    out.uvlamp.push(K.merge([K.cyl(6, yc + H * 0.08 - H * 0.17, yc + H * 0.08 + H * 0.17, { seg: 24 }), sph(6, 0, yc + H * 0.25, 0)]).translate(0, 0, -2));
    out.pid_el.push(K.merge([K.box(rs * 1.2, 2, 10).translate(0, yc - H * 0.14, -2), K.box(rs * 1.2, 2, 10).translate(0, yc - H * 0.2, -2)]));
  }
  return out;
}
