// Бобышка с зажимным соединением вдоль +y: низ (0) — на трубе, верх (Hf) — выход стержня датчика. Ось трубы — x.
export default function (P, K) {
  const { Rt, Hb, rb, Rb, Hf } = P;
  // бобышка: полый цилиндр с фаской сверху и внутренней резьбой под корпус (кольцами)
  const boss = [K.lathe([[rb, 0], [Rb, 0], [Rb, Hb - 2], [Rb - 2, Hb], [rb, Hb], [rb, 0]], { seg: 40 })];
  // шов по седлу трубы: кольцо, нижние точки опущены на поверхность трубы (y = √(Rt² − z²) − Rt)
  const weld = K.lathe([[Rb, 3], [Rb + 3.5, 0], [Rb + 3.5, -0.01], [Rb, -0.01]], { seg: 40 });
  const a = weld.attributes.position;
  for (let i = 0; i < a.count; i++) if (a.getY(i) < 0.5) { const z = a.getZ(i); a.setY(i, Math.sqrt(Math.max(0, Rt * Rt - z * z)) - Rt - 0.2); }
  weld.computeVertexNormals();
  // корпус соединения: резьба в бобышке (не видна) и шестигранник
  const af = Math.round(Rb * 2.1), y1 = Hb, y2 = Hb + 12, y3 = Hf;
  const body = [K.merge([K.hex(af, y1, y2), K.lathe([[rb, y1], [rb + 3, y1], [rb + 3, y2], [rb, y2]], { seg: 28 })])];
  const nut = [K.merge([K.hex(af - 4, y2 + 1, y3), K.lathe([[rb, y2 + 1], [rb + 2.5, y2 + 1], [rb + 2.5, y3], [rb, y3]], { seg: 28 })])];
  const ferrule = [K.lathe([[rb - 0.6, y2 - 3], [rb + 1.5, y2 - 1], [rb + 1.5, y2 + 3], [rb - 0.6, y2 + 5]], { seg: 28 })];
  return { boss, weld: [weld], body, nut, ferrule };
}
