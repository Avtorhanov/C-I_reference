// Сенсор вихрей: посадка в гнезде — y = 0, корпус над ней до Hs, зонд вниз до −Lz. Лопатка зонда — в плоскости x–y
// (вдоль потока), качается поперёк (по z).
export default function (P, K) {
  const { Lz, ds, Hs, dz } = P, r = ds / 2, rz = dz / 2, lv = Math.min(Lz * 0.55, 40), w = Math.max(dz * 1.6, 8);
  const housing = [K.merge([
    K.lathe([[rz + 0.5, 0], [r, 0], [r, 3.5], [r - 1, 4.5], [r - 3, 4.5], [r - 3, Hs - 3], [r - 4.5, Hs], [rz + 0.5, Hs]], { seg: 40 }),
    K.hex(Math.max(10, r * 1.1), Hs, Hs + 5, { ch: 0.6 })
  ])];
  // стержень зонда и лопатка внизу: тонкая пластина вдоль потока, скруглённый низ
  const blade = K.rbox(w, lv, Math.max(2.4, dz * 0.4), 1.2, 2).translate(0, -Lz + lv / 2, 0);
  const probe = [K.merge([K.cyl(rz, -Lz + lv - 2, 1, { seg: 20 }), blade])];
  const piezo = [K.merge([-1, 1].map(s => K.box(r * 0.9, 4, 1.6).translate(0, 7, s * 2.2)))];
  const leads = [K.merge([-1, 1].map(s => K.cyl(0.8, 8, Hs + 9, { seg: 8 }).translate(s * 2.5, 0, 0)))];
  return { probe, housing, piezo, leads };
}
