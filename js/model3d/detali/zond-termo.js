// Зонд вдоль −y: верх (0) — торец переходника к корпусу, низ (−L) — защитная скоба с чувствительными элементами.
export default function (P, K) {
  const { L, rp, Ha } = P, yb = -L;
  // стержень: от торца наконечника (yb + 20) до переходника; конец стержня — с фаской
  const rod = [K.lathe([[0, yb + 18], [rp - 1.2, yb + 18], [rp, yb + 19.2], [rp, -Ha], [0, -Ha]], { seg: 32 })];
  // переходник: конус от стержня к горловине корпуса (r 17), торец плоский
  const head = [K.lathe([[0, -Ha], [rp, -Ha], [17, -10], [18, -9], [18, -1], [17, 0], [0, 0]], { seg: 40 })];
  const wires = [K.merge([-1, 1].map(s => K.cyl(1, yb + 20, -Ha, { seg: 8 }).translate(0, 0, s * 2.2)))];
  // скоба: кольцо внизу и две стойки по потоку (вдоль x), элементы между ними
  const guard = [K.merge([
    K.lathe([[rp + 2, yb], [rp + 5, yb], [rp + 5, yb + 4], [rp + 2, yb + 4], [rp + 2, yb]], { seg: 32 }),
    K.box(3, 16, 3).translate(-rp - 3.5, yb + 11, 0), K.box(3, 16, 3).translate(rp + 3.5, yb + 11, 0)
  ])];
  const pin = z => K.merge([K.cyl(2.6, yb + 4, yb + 18.5, { seg: 16 }), K.lathe([[0, yb + 2.6], [1.6, yb + 3], [2.6, yb + 4]], { seg: 16 })]).translate(0, 0, z);
  return { rod, head, wires, guard, heated: [pin(-5)], ref: [pin(5)] };
}
