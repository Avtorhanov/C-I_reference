// Защитная гильза вдоль y: начало — наружная поверхность трубы (порт pipe), вверх — присоединение и горловина, вниз — стержень.
// vid 0 — резьбовая в приварной бобышке, 1 — приварная во втулке, 2 — фланцевая на патрубке с ответным фланцем.
export default function (P, K) {
  const { vid, rt, pt, rn, r1, r2, fl, rnz, rbody, Hs, Hg, Rb, ytop, ydno, Lb, db, Hb, Hp, Rt } = P, rb = db / 2;
  // шестигранник с отверстием (канал под вставку не перекрыт)
  const hexRing = (af, y0, y1, rin) => {
    const R = af / Math.sqrt(3), s = new K.THREE.Shape();
    for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; i ? s.lineTo(R * Math.cos(a), R * Math.sin(a)) : s.moveTo(R * Math.cos(a), R * Math.sin(a)); }
    s.holes.push(K.circle(rin)); return K.slab(s, y0, y1, { b: 0.6, curve: 16 });
  };
  const out = { boss: [], weld: [], body: [], stem: [], flanec: [], studs: [] };
  // шов по седлу трубы вокруг бобышки (нижние точки — на поверхность трубы, как у zazhimnoe-soedinenie)
  const weld = K.lathe([[Rb, 3], [Rb + 3.5, 0], [Rb + 3.5, -0.01], [Rb, -0.01]], { seg: 40 });
  const a = weld.attributes.position;
  for (let i = 0; i < a.count; i++) if (a.getY(i) < 0.5) { const z = a.getZ(i); a.setY(i, Math.sqrt(Math.max(0, Rt * Rt - z * z)) - Rt - 0.2); }
  weld.computeVertexNormals(); out.weld.push(weld);
  // горловина с внутренней резьбой под ниппель (кольцами не показана — глубина 14 мм), ниже — канал
  const neck = (y0, r) => K.lathe([[rb, y0], [r, y0], [r, Hg - 1], [r - 1, Hg], [rn + 0.4, Hg], [rn + 0.4, Hg - 14], [rb, Hg - 14], [rb, y0]], { seg: 40 });
  if (vid === 0) {
    out.boss.push(K.lathe([[rt + 0.4, 0], [Rb, 0], [Rb, Hb - 2], [Rb - 2, Hb], [rt + 0.4, Hb], [rt + 0.4, 0]], { seg: 40 }));
    const af = Math.max(27, Math.round(2 * rt + 7));
    out.body.push(K.thread(rt, pt, Hb - 14, Hb - 0.01, { inner: rb, seg: 32 }), hexRing(af, Hb, Hb + 12, rb), neck(Hb + 12, 13));
  } else if (vid === 1) {
    out.boss.push(K.lathe([[rbody, 0], [Rb, 0], [Rb, 5], [rbody, 7], [rbody, 0]], { seg: 40 }));
    out.body.push(K.lathe([[rb, 0], [rbody, 0], [rbody, Hg - 1], [rbody - 1, Hg], [rn + 0.4, Hg], [rn + 0.4, Hg - 14], [rb, Hg - 14], [rb, 0]], { seg: 40 }));
  } else {
    // патрубок DN25 (Ø33,7 — типовое) с плоским приварным фланцем и фланец гильзы на нём
    const flange = (y0, y1, rin) => {
      const sh = K.disc(fl.D / 2); sh.holes.push(K.circle(rin));
      for (let i = 0; i < fl.bn; i++) { const q = Math.PI / fl.bn + i * Math.PI * 2 / fl.bn; sh.holes.push(K.circle(fl.d2 / 2, fl.k / 2 * Math.cos(q), fl.k / 2 * Math.sin(q))); }
      return K.slab(sh, y0, y1, { b: 0.8, curve: 40 });
    };
    out.boss.push(K.lathe([[rnz - 3.2, 0], [rnz, 0], [rnz, Hp], [rnz - 3.2, Hp], [rnz - 3.2, 0]], { seg: 40 }), flange(Hp - fl.b, Hp, rnz + 0.2),
      K.lathe([[rnz, Hp - fl.b - 4], [rnz + 4, Hp - fl.b], [rnz, Hp - fl.b]], { seg: 40 }));
    out.flanec.push(flange(Hp, Hp + fl.b, rb));
    const rs = fl.d2 / 2 - 1, nh = rs * 1.6, y0 = Hp - fl.b - nh - 3, y1 = Hp + fl.b + nh + 3;
    const one = K.merge([K.thread(rs, 1.5, y0, y1, { seg: 10 }), K.hex(rs * 3, Hp + fl.b, Hp + fl.b + nh), K.hex(rs * 3, Hp - fl.b - nh, Hp - fl.b)]);
    out.studs.push(K.merge(K.around(fl.bn, q => one.clone().translate(fl.k / 2 * Math.cos(q + Math.PI / fl.bn), 0, -fl.k / 2 * Math.sin(q + Math.PI / fl.bn)))));
    out.body.push(neck(Hs, 13));
  }
  // стержень: конус r1 → r2, фаска на конце, глухой канал до дна
  out.stem.push(K.lathe([[rb, ytop], [r1, ytop], [r2, -Lb + 2], [r2 - 2, -Lb], [0, -Lb], [0, ydno], [rb, ydno], [rb, ytop]], { seg: 32 }));
  return out;
}
