// Ниппель вдоль y: начало — торец гильзы (порт gilza, резьба вниз), вверху — торец головки (порт head, резьба вверх).
export default function (P, K) {
  const { ra, pa, rb, pb, Lr, Lth, rk } = P;
  const hexRing = (af, y0, y1, rin) => {
    const R = af / Math.sqrt(3), s = new K.THREE.Shape();
    for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; i ? s.lineTo(R * Math.cos(a), R * Math.sin(a)) : s.moveTo(R * Math.cos(a), R * Math.sin(a)); }
    s.holes.push(K.circle(rin)); return K.slab(s, y0, y1, { b: 0.6, curve: 16 });
  };
  const af = Math.max(27, Math.round(2 * Math.max(ra, rb) + 7)), rt = Math.max(ra, rb) + 1;
  const body = [hexRing(af, 0, 12, rk), K.lathe([[rk, 12], [rt, 12], [rt, Lr - 10], [rk, Lr - 10], [rk, 12]], { seg: 32 })];
  const threads = [K.thread(ra, pa, -Lth, 0, { inner: rk, seg: 28 }), K.thread(rb, pb, Lr, Lr + Lth, { inner: rk, seg: 28 })];
  const nut = [hexRing(af, Lr - 10, Lr, rk)];
  return { body, threads, nut };
}
