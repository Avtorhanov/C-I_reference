// Пьезопреобразователь вдоль +y (наружу из гнезда), начало — торец гнезда; хвостовик уходит в −y на ins.
export default function (P, K) {
  const { rT, lt, ins } = P, rs = rT * 0.6;
  const body = [K.merge([
    K.hex(rT * 2, 0, 5),
    K.lathe([[0, 5], [rT * 0.92, 5], [rT * 0.92, lt - 5], [rT * 0.8, lt - 2], [rT * 0.45, lt], [rT * 0.45, lt + 4], [0, lt + 4]], { seg: 28 })
  ])];
  const shaft = [K.cyl(rs, -ins + 2.5, 0, { seg: 20 })];
  const piezo = [K.cyl(rs * 0.92, -ins, -ins + 2.5, { seg: 20 })];
  return { body, shaft, piezo };
}
