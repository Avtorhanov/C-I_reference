// Измерительная труба УЗ расходомера вдоль x, начало — середина на оси. Гнёзда — по лучам (sock в описании).
export default function (P, K) {
  const { L, Df, D1, nbo, Hf, nb, R, rt, ro, Lb, ls, rc, rh, rf, rT, hb, ytop, sock } = P;
  const T = K.THREE, X = 'x', pr = Math.min(30, ro * 0.6);   // площадка под стойку
  const body = [K.lathe([[R, -Lb / 2], [rt, -Lb / 2], [rt, Lb / 2], [R, Lb / 2], [R, -Lb / 2]], { axis: X, seg: 64 })];
  // обечайка с фасками и площадка сверху под стойку
  const shell = [K.lathe([[rt, -ls / 2], [ro - 8, -ls / 2], [ro, -ls / 2 + 8], [ro, ls / 2 - 8], [ro - 8, ls / 2], [rt, ls / 2]], { axis: X, seg: 72 }),
    K.lathe([[0, ro - 12], [pr - 2, ro - 12], [pr, ro - 10], [pr, ytop - 1], [pr - 1, ytop], [0, ytop]], { seg: 40 })];
  const coll = s => [K.lathe([[R, 0], [rc, 0], [rc, Lb / 2 - ls / 2], [R, Lb / 2 - ls / 2]], { axis: X, seg: 56 }).translate(s > 0 ? ls / 2 : -Lb / 2, 0, 0)];
  // фланец: диск с выступом уплотнительной поверхности 2 мм (внутри строительной длины) и отверстиями под болты
  const fl = s => {
    const sh = K.disc(Df / 2); sh.holes.push(K.circle(R + 0.1, 0, 0));
    for (let i = 0; i < nbo; i++) { const a = Math.PI / nbo + i * Math.PI * 2 / nbo; sh.holes.push(K.circle(rh, D1 / 2 * Math.cos(a), D1 / 2 * Math.sin(a))); }
    const plate = K.slab(sh, 0, Hf - 2, { b: 0.8, curve: 48 }).rotateZ(-Math.PI / 2);   // вдоль +x от 0
    const face = K.lathe([[R, 0], [rf, 0], [rf, 2], [R, 2]], { axis: X, seg: 64 });
    if (s < 0) { plate.translate(-L / 2 + 2, 0, 0); face.translate(-L / 2, 0, 0); }
    else { plate.rotateY(Math.PI).translate(L / 2 - 2, 0, 0); face.rotateY(Math.PI).translate(L / 2, 0, 0); }
    return [plate, face];
  };
  // болт: головка с обратной стороны фланца, стержень с резьбой выходит за уплотнительную поверхность (в ответный фланец)
  const bolts = s => {
    const rb = rh * 0.78, head = rb * 0.7, x0 = -L / 2 - 20, x1 = -L / 2 + Hf;
    const one = K.merge([K.thread(rb, Math.max(1.5, rb * 0.25), x0, x1, { axis: X, seg: 10 }), K.hex(rb * 3.2, x1, x1 + head, { axis: X })]);
    const out = []; for (let i = 0; i < nbo; i++) { const a = Math.PI / nbo + i * Math.PI * 2 / nbo; out.push(one.clone().translate(0, D1 / 2 * Math.cos(a), -D1 / 2 * Math.sin(a))); }
    const m = K.merge(out); if (s > 0) m.rotateY(Math.PI); return [m];
  };
  // гнёзда: патрубок по оси луча от стенки до торца (порт), в торце — отверстие под хвостовик датчика
  const gn = [], Y = new T.Vector3(0, 1, 0);
  for (let k = 0; k < Math.max(1, Math.min(5, Math.round(nb))); k++) for (const side of [1, -1]) {
    const o = sock(k, side), g = K.lathe([[rT * 0.6 + 0.4, o.s * 0.3], [rT + 3, o.s * 0.3], [rT + 3, o.s + hb - 1], [rT + 2, o.s + hb], [rT * 0.6 + 0.4, o.s + hb]], { seg: 28 });
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(Y, new T.Vector3(...o.d).normalize())).translate(...o.P);
    gn.push(g);
  }
  return { body, shell, collars_1: coll(-1), collars_2: coll(1), flange_1: fl(-1), flange_2: fl(1), bolts_1: bolts(-1), bolts_2: bolts(1), gnezda: [K.merge(gn)] };
}
