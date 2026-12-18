// Кабельный ввод вдоль +y (наружу), резьба уходит в −y на L. Заглушка — vid 1.
export default function (P, K) {
  const { r, L, vid, kabel, T } = P, af = Math.round(r * 2.4);
  const thread = [K.thread(r, T.p, -L, 0, { seg: 28 })];
  if (vid === 1) return { thread, plug: [K.merge([K.hex(af, 0, 5), K.lathe([[0, 5], [r * 0.9, 5], [r * 0.75, 6.5], [0, 6.5]], { seg: 24 })])] };
  const body = [K.merge([
    K.hex(af, 0, 7),
    K.lathe([[r * 0.95, 7], [r * 1.12, 7], [r * 1.12, 14], [r * 0.95, 14]], { seg: 32 }),
    K.hex(af - 2, 14, 21),
    K.lathe([[r * 0.55, 21], [r * 1.05, 21], [r * 0.95, 25], [r * 0.6, 27], [r * 0.55, 27]], { seg: 32 })
  ])];
  const seal = [K.lathe([[r * 0.45, 12], [r * 0.85, 12], [r * 0.85, 22], [r * 0.45, 22]], { seg: 24 })];
  const cable = kabel ? [K.cyl(r * 0.45, 4, 60, { seg: 16 })] : [];
  return { body, thread, seal, cable };
}
