// Проходной корпус клапана: ось потока — x, вверх — к крышке. Начало — центр корпуса на оси трубы.
// Шаровая полость с отверстиями под патрубки и горловину, перегородка с седлом (S-образный ход среды), плунжер над седлом.
export default function (P, K) {
  const { THREE } = K, { DN, L, Hb, Rt, fl, s, rn, rni, Ri, rs, Hp, har } = P, Ro = Ri + s;
  const alongX = g => g.rotateZ(-Math.PI / 2);
  const rt = Rt - 14, rti = rt - s;              // горловина под крышку
  // сфера без треугольников в отверстиях (патрубки по x, горловина вверх); flip — внутренняя поверхность
  const ball = (R, rx, ry, flip) => {
    const g = new THREE.SphereGeometry(R, 56, 40).toNonIndexed(), a = g.attributes.position.array, keep = [];
    for (let i = 0; i < a.length; i += 9) {
      const cx = (a[i] + a[i + 3] + a[i + 6]) / 3, cy = (a[i + 1] + a[i + 4] + a[i + 7]) / 3, cz = (a[i + 2] + a[i + 5] + a[i + 8]) / 3;
      if (Math.hypot(cy, cz) < rx && Math.abs(cx) > R * 0.3) continue;
      if (Math.hypot(cx, cz) < ry && cy > R * 0.3) continue;
      if (flip) keep.push(a[i], a[i + 1], a[i + 2], a[i + 6], a[i + 7], a[i + 8], a[i + 3], a[i + 4], a[i + 5]);
      else for (let k = 0; k < 9; k++) keep.push(a[i + k]);
    }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); out.computeVertexNormals();
    return out;
  };
  const xin = Math.sqrt(Math.max(1, Ri * Ri - rni * rni)) * 0.97, yin = Math.sqrt(Math.max(1, Ri * Ri - rti * rti)) * 0.97;
  const tube = (r0, r1, a, b) => K.lathe([[r1, a], [r0, a], [r0, b], [r1, b], [r1, a]], { seg: 48 });
  const body = [ball(Ro, rn - 0.6, rt - 0.6, false), ball(Ri, rni + 0.6, rti + 0.6, true)];
  // патрубки от фланцев до полости, горловина
  for (const sg of [-1, 1]) {
    const x0 = sg * (L / 2 - fl.b), x1 = sg * xin;
    body.push(alongX(tube(rn, rni, Math.min(x0, x1), Math.max(x0, x1))));
    // утолщение у фланца
    body.push(alongX(K.lathe(sg > 0 ? [[rn, x0 - 12], [rn + 5, x0], [rn, x0]] : [[rn, x0], [rn + 5, x0], [rn, x0 + 12]], { seg: 40 })));
  }
  body.push(tube(rt, rti, yin, Hb - 14));
  body.push(K.lathe([[rti, Hb - 14], [Rt, Hb - 14], [Rt, Hb], [rti, Hb], [rti, Hb - 14]], { seg: 56 }));
  // перегородка: горизонтальная плита с отверстием под седло и две стенки (слева — вверх, справа — вниз): S-образный ход среды
  const t = s + 2, xw = rs + 10, ch = x => Math.sqrt(Math.max(0, Ri * Ri - x * x)) - 0.5;
  {
    const sh = new THREE.Shape(), N = 12, xa = -xw - t, xb = xw + t;
    sh.moveTo(xa, -ch(xa));
    for (let i = 0; i <= N; i++) { const x = xa + (xb - xa) * i / N; sh.lineTo(x, -ch(x)); }
    for (let i = N; i >= 0; i--) { const x = xa + (xb - xa) * i / N; sh.lineTo(x, ch(x)); }
    sh.holes.push(K.circle(rs + 5, 0, 0));
    body.push(K.slab(sh, -t, 0, { curve: 32 }));
    // стенки: полукруг сечения полости плоскостью x = const, толщина t
    const wall = (x0, up) => {
      const c = ch(Math.abs(x0) + t), w = new THREE.Shape(), M = 16;
      w.moveTo(0, -c);
      for (let i = 0; i <= M; i++) { const a = -Math.PI / 2 + Math.PI * i / M; w.lineTo(-c * Math.cos(a), c * Math.sin(a)); }
      const g = K.slab(w, 0, t, { curve: 24 });   // форма (sx, sy) → (sx, −sy), толщина по y
      g.rotateZ(-Math.PI / 2);                     // толщина → x, sx → −y, z = −sy
      if (!up) g.rotateX(Math.PI);                 // вниз
      return g.translate(x0, 0, 0);
    };
    body.push(wall(-xw - t, true), wall(xw, false));
  }
  // фланцы на входе и выходе: EN 1092-1 PN6 (BOLTS)
  const flanges = [];
  for (const sg of [-1, 1]) {
    const sh = K.disc(fl.D / 2); sh.holes.push(K.circle(rni, 0, 0));
    for (let i = 0; i < fl.bn; i++) { const a = Math.PI / fl.bn + i * Math.PI * 2 / fl.bn; sh.holes.push(K.circle(fl.d2 / 2, fl.k / 2 * Math.cos(a), fl.k / 2 * Math.sin(a))); }
    const f = alongX(K.slab(sh, 0, fl.b, { b: 0.8, curve: 40 }));
    f.translate(sg > 0 ? L / 2 - fl.b : -L / 2, 0, 0);
    flanges.push(f);
  }
  // седло: кольцо с фаской в отверстии перегородки, верх — кромка на y = 2
  const seat = [K.lathe([[rs, -t - 2], [rs + 5, -t - 2], [rs + 5, 0], [rs + 3, 2], [rs + 0.6, 2], [rs, 1], [rs, -t - 2]], { seg: 48 })];
  // плунжер: цилиндр с профилем — у линейного конус почти прямой, у равнопроцентного — выпуклый «тюльпан»
  const rp = rs + 3, dt = rs * 1.1, pr = [[0, 2 - dt]];
  for (let i = 0; i <= 8; i++) { const u = i / 8, k = har ? Math.pow(u, 0.45) : u; pr.push([rs * (0.3 + 0.7 * k), 2 - dt + dt * u]); }
  pr.push([rs + 1.2, 2.6], [rp, 5], [rp, 2 + Hp - 3], [rp - 3, 2 + Hp], [0, 2 + Hp]);
  const plug = [K.lathe(pr, { seg: 40 })];
  return { body, flanges, seat, plug };
}
