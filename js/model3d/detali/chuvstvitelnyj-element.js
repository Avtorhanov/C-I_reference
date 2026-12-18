// Вставка вдоль +y: начало — конец (порт tip), верх — опора в головке (y = L).
export default function (P, K) {
  const { L, re, vid, n } = P, t = 0.6, ri = re - t;
  const sheath = [K.lathe([[0, 0], [re * 0.7, 0], [re, re * 0.35], [re, L - 6], [ri, L - 6], [ri, 1], [0, 1]], { seg: 24 })];
  const bush = [K.lathe([[ri, L - 6], [re + 0.8, L - 6], [re + 0.8, L], [ri, L], [ri, L - 6]], { seg: 24 })];
  const mgo = [K.cyl(ri - 0.05, vid ? 3 : 9, L - 7, { seg: 16, open: true })];
  const rw = ri * 0.5, y0 = vid ? 2.6 : 8.5;
  const wires = [], wmat = ['brass', 'steelHi'];
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 + i * Math.PI * 2 / n, x = rw * Math.cos(a), z = rw * Math.sin(a);
    const g = K.cyl(0.35, y0, L + 6, { seg: 8 }).translate(x, 0, z);
    wires.push(vid ? { geo: g, mat: wmat[i % 2] } : g);
  }
  // ТС — элемент-цилиндр у конца; ТП — спай: жилы сходятся в шарик
  const element = vid ? [K.lathe([[0, 1.3], [1.0, 1.6], [1.25, 2.4], [1.0, 3.2], [0, 3.4]], { seg: 16 })]
    : [K.cyl(Math.min(1.4, ri - 0.2), 2, 8.5, { seg: 16 })];
  return { sheath, bush, mgo, wires, element };
}
