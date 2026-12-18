// Штуцер вдоль −y: верх (0) — к сенсорному блоку, низ (−Hs) — к процессу.
export default function (P, K) {
  const { vid, Hs, Th, rt, Rf } = P;
  const body = [K.hex(27, -14, 0)], iso = [];
  if (vid === 0) {
    body.push(K.lathe([[0, -14], [rt - 1, -14], [rt - 1, -Hs + 14], [0, -Hs + 14]], { seg: 32 }));
    body.push(K.thread(rt, Th.p, -Hs, -Hs + 14, { seg: 32 }));
    body.push(K.lathe([[rt + 1, -14.6], [rt + 4.5, -14.6], [rt + 4.5, -14], [rt + 1, -14]], { seg: 32 }));   // прокладка-кольцо под шестигранником
    iso.push(K.corr(rt - 1.6, { amp: 0.45 }).translate(0, -Hs + 0.8, 0));
  } else if (vid === 1) {
    // внутренняя резьба: стакан с ниткой внутри
    const pr = [[rt - 1.1, -Hs], [15, -Hs], [15, -14], [0, -14], [0, -Hs + 15], [rt - 1.1, -Hs + 15]];
    for (let y = -Hs + 15; y > -Hs; y -= Th.p) { pr.push([rt, y - Th.p * 0.45]); pr.push([rt - 1.1, Math.max(-Hs, y - Th.p)]); }
    body.push(K.lathe(pr, { seg: 36 }));
    iso.push(K.corr(rt - 2, { amp: 0.45 }).translate(0, -Hs + 15.5, 0));
  } else {
    body.push(K.cyl(13, -Hs + 14, -14, { seg: 32 }));
    const s = K.disc(Rf); for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; s.holes.push(K.circle(5.5, Rf * 0.78 * Math.cos(a), Rf * 0.78 * Math.sin(a))); }
    body.push(K.slab(s, -Hs + 2, -Hs + 14, { b: 1 }));
    body.push(K.lathe([[Rf * 0.57, -Hs], [Rf * 0.64, -Hs], [Rf * 0.64, -Hs + 2], [Rf * 0.57, -Hs + 2]], { seg: 48 }));   // уплотнительный выступ
    iso.push(K.corr(Rf * 0.56, { rings: 5, amp: 0.8 }).translate(0, -Hs + 1.2, 0));
  }
  const y0 = vid === 1 ? -Hs + 16 : -Hs + 2;
  // kanal = 1 (манометр): мембраны нет, канал со средой — на всю длину штуцера
  if (P.kanal) return { body, iso: [], oil: [K.cyl(2, -Hs + (vid === 0 ? 0.01 : 0), -0.01, { seg: 12 })] };
  return { body, iso, oil: [K.cyl(2, y0, 0, { seg: 12 })] };
}
