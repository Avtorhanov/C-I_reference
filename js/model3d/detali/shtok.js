// Шток вдоль +y от 0 до L: резьба на концах, гладкая середина.
export default function (P, K) {
  const { d, L, lt } = P, r = d / 2, l = Math.min(lt, L / 4);
  return { rod: [K.merge([K.thread(r, 1.5, 0, l, { seg: 20 }), K.cyl(r, l, L - l, { seg: 24 }), K.thread(r, 1.5, L - l, L, { seg: 20 })])] };
}
