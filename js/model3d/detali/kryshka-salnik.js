// Крышка клапана: начало — нижняя плоскость фланца на оси штока, вверх — к раме. Шпильки идут вниз в фланец корпуса (cross).
export default function (P, K) {
  const { Rt, tb, H, ds, tk, Rs, rg, rk } = P, rb = ds / 2 + 1;
  // фланец, горловина, сальниковая камера, площадка рамы — одно тело вращения с отверстием под шток и камерой набивки
  const rn = Math.max(ds / 2 + 12, Rs - 6);
  const bonnet = [K.lathe([
    [rb, 0], [Rt, 0], [Rt, tb - 1], [Rt - 1, tb], [rn + 6, tb], [rn, tb + 10], [rn, H - 30], [Rs, H - 22], [Rs, H], [rg, H],
    [rg, H - 40], [rb, H - 40], [rb, 0]], { seg: 56 })];
  const studs = [K.merge(K.around(4, a => K.merge([
    K.thread(4, 1.5, -tk + 2, tb + 12, { seg: 10 }), K.hex(13, tb, tb + 8)]).translate(rk * Math.cos(a), 0, rk * Math.sin(a)), Math.PI / 4))];
  // набивка: кольца в камере, нажимная втулка сверху (верх — ниже площадки рамы)
  const packing = [K.merge([0, 1, 2, 3, 4].map(i => K.lathe([[ds / 2 + 0.2, H - 39 + i * 5], [rg - 0.2, H - 39 + i * 5], [rg - 0.2, H - 35 + i * 5], [ds / 2 + 0.2, H - 35 + i * 5], [ds / 2 + 0.2, H - 39 + i * 5]], { seg: 32 })))];
  const gland = [K.lathe([[ds / 2 + 0.4, H - 14], [rg - 0.3, H - 14], [rg - 0.3, H - 1], [ds / 2 + 0.4, H - 1], [ds / 2 + 0.4, H - 14]], { seg: 32 })];
  return { bonnet, studs, packing, gland };
}
