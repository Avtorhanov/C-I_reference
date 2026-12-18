// Участок трубы вдоль x, начало — середина на оси. Фланцы EN 1092-1 PN6 тип 01 (BOLTS).
export default function (P, K) {
  const { Dp, L, styk, gap, otbor, fl, ri, hb } = P, konc = P.konc || 0, R = Dp / 2;
  const alongX = g => g.rotateZ(-Math.PI / 2);
  const tube = (x0, x1) => alongX(K.lathe([[ri, x0], [R, x0], [R, x1], [ri, x1], [ri, x0]], { seg: 64 }));
  const out = { pipe: [], flanges: [], studs: [], boss: [], tap: [] };
  const g2 = styk ? gap / 2 : 0;
  if (styk) {
    out.pipe.push(tube(-L / 2, -g2), tube(g2, L / 2));
    for (const s of [-1, 1]) {
      const sh = K.disc(fl.D / 2); sh.holes.push(K.circle(R + 0.2, 0, 0));
      for (let i = 0; i < fl.bn; i++) { const a = Math.PI / fl.bn + i * Math.PI * 2 / fl.bn; sh.holes.push(K.circle(fl.d2 / 2, fl.k / 2 * Math.cos(a), fl.k / 2 * Math.sin(a))); }
      const f = K.slab(sh, 0, fl.b, { b: 0.8, curve: 48 }); alongX(f);
      if (s < 0) f.translate(-g2 - fl.b, 0, 0); else f.translate(g2, 0, 0);
      out.flanges.push(f);
      const xb = s * (g2 + fl.b);   // сварной шов с обратной стороны
      out.flanges.push(alongX(K.lathe(s > 0 ? [[R, xb], [R + 4, xb], [R, xb + 4]] : [[R, xb - 4], [R + 4, xb], [R, xb]], { seg: 48 })));
    }
    // шпильки с гайками: d ≈ отверстие − 2 мм (не проверено)
    const rs = fl.d2 / 2 - 1, nh = rs * 1.6, half = g2 + fl.b + nh + 4;
    const one = K.merge([K.thread(rs, 2, -half, half, { seg: 10 }), K.hex(rs * 3, g2 + fl.b, g2 + fl.b + nh), K.hex(rs * 3, -g2 - fl.b - nh, -g2 - fl.b)]);
    alongX(one);
    for (let i = 0; i < fl.bn; i++) { const a = Math.PI / fl.bn + i * Math.PI * 2 / fl.bn; out.studs.push(one.clone().translate(0, fl.k / 2 * Math.cos(a), -fl.k / 2 * Math.sin(a))); }
    out.studs = [K.merge(out.studs)];
  } else out.pipe.push(tube(-L / 2, L / 2));
  if (konc) {   // фланцы на концах: наружная плоскость фланца — торец участка, шов с внутренней стороны
    for (const s of [-1, 1]) {
      const sh = K.disc(fl.D / 2); sh.holes.push(K.circle(R + 0.2, 0, 0));
      for (let i = 0; i < fl.bn; i++) { const a = Math.PI / fl.bn + i * Math.PI * 2 / fl.bn; sh.holes.push(K.circle(fl.d2 / 2, fl.k / 2 * Math.cos(a), fl.k / 2 * Math.sin(a))); }
      const f = K.slab(sh, 0, fl.b, { b: 0.8, curve: 48 }); alongX(f);
      f.translate(s > 0 ? L / 2 - fl.b : -L / 2, 0, 0);
      out.flanges.push(f);
      const xb = s * (L / 2 - fl.b);
      out.flanges.push(alongX(K.lathe(s > 0 ? [[R, xb - 4], [R + 4, xb], [R, xb]] : [[R, xb], [R + 4, xb], [R, xb + 4]], { seg: 48 })));
    }
  }
  if (otbor) {
    out.boss.push(K.lathe([[3, R - 2.5], [9, R - 2.5], [9, R + hb - 1], [8, R + hb], [3, R + hb]], { seg: 24 }));
    out.tap.push(K.cyl(3, ri, R + hb, { seg: 12 }));
  }
  return out;
}
