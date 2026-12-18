// Проточная часть вихревого расходомера: ось трубы — x, начало — середина на оси. Прилив с гнездом сенсора — сверху в x = xs.
export default function (P, K) {
  const { L, D, K: Kb, C, nb, db, xs, rp, rs, rh, R, ro, yb, ys, y0 } = P;
  const alongX = g => g.rotateZ(-Math.PI / 2);
  const xi = L / 2 - C, hub = Math.min(8, (D / 2 - ro) * 0.4), hl = Math.min(14, xi * 0.3);
  // труба со ступицами к фланцам (плавный переход), внутри — проход d
  const body = [alongX(K.lathe([[R, -xi], [ro + hub, -xi], [ro + hub * 0.3, -xi + hl], [ro, -xi + hl * 1.6], [ro, xi - hl * 1.6], [ro + hub * 0.3, xi - hl], [ro + hub, xi], [R, xi], [R, -xi]], { seg: 64 }))];
  // фланцы с отверстиями под болты, фаска по краю
  const flange = s => {
    const sh = K.disc(D / 2); sh.holes.push(K.circle(R + 0.1, 0, 0));
    for (let i = 0; i < nb; i++) { const a = Math.PI / nb + i * Math.PI * 2 / nb; sh.holes.push(K.circle(db / 2 + 1, Kb / 2 * Math.cos(a), Kb / 2 * Math.sin(a))); }
    const f = alongX(K.slab(sh, 0, C, { b: 1, curve: 28 }));
    return s < 0 ? f.translate(-L / 2, 0, 0) : f.translate(xi, 0, 0);
  };
  // болт: головка снаружи фланца, гайка с обратной стороны (к ответному фланцу болт не продолжается — его нет)
  const bolts = s => {
    const r = db / 2, nh = db * 0.8, one = K.merge([K.cyl(r * 0.92, -C - nh - 3, 6, { seg: 12 }), K.hex(db * 1.5, -C - nh, -C), K.hex(db * 1.5, 0, nh)]);
    // вдоль y от торца фланца (y = 0) наружу; повернуть к оси x
    if (s < 0) one.rotateZ(Math.PI / 2).translate(-L / 2, 0, 0); else one.rotateZ(-Math.PI / 2).translate(L / 2, 0, 0);
    const out = []; for (let i = 0; i < nb; i++) { const a = Math.PI / nb + i * Math.PI * 2 / nb; out.push(one.clone().translate(0, Kb / 2 * Math.cos(a), -Kb / 2 * Math.sin(a))); }
    return [K.merge(out)];
  };
  // прилив: снаружи цилиндр rp с фаской, внутри гнездо rs до посадки ys, ниже — отверстие зонда rh
  const boss = [K.lathe([[rh, y0], [rp, y0], [rp, yb - 2], [rp - 2, yb], [rs, yb], [rs, ys], [rh, ys], [rh, y0]], { seg: 48 }).translate(xs, 0, 0)];
  return { body, boss, flange_in: [flange(-1)], flange_out: [flange(1)], bolts_in: bolts(-1), bolts_out: bolts(1) };
}
