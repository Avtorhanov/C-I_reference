// Сенсорный модуль: корпус-тело вращения с горловиной, мембраны, капилляры, ёмкостная ячейка. Начало — центр низа.
export default function (P, K) {
  const { vhody, Dm, Hm, A, rIso, yc, hb, rn } = P, R = Dm / 2, two = vhody === 2;
  const out = { body: [], iso: [], oil: [], cell: [], sens: [], plates: [], fill: [] };
  // корпус: основание, бочка, плечо, горловина с резьбой
  const r0 = two ? 0 : 10;
  out.body.push(K.lathe([[r0, hb], [R - 2, hb], [R, hb + 2], [R, Hm * 0.6], [R - 1.2, Hm * 0.64], [R * 0.93, Hm * 0.68], [rn + 6, Hm - 13], [rn + 1, Hm - 12], [r0 ? 6 : 0, Hm - 12]], { seg: 56 }));
  out.body.push(K.thread(rn, 1.6, Hm - 12, Hm, { seg: 36 }));
  out.body.push(K.lathe([[R + 0.4, Hm * 0.2], [R + 0.4, Hm * 0.24]], { seg: 56 }));   // поясок
  if (two) {   // копланарное основание с гнёздами мембран
    const s = K.disc(R - 0.5); s.holes.push(K.circle(rIso + 1.5, -A / 2, 0), K.circle(rIso + 1.5, A / 2, 0));
    out.body.push(K.slab(s, 0, hb, { b: 0.8 }));
    for (const x of [-A / 2, A / 2]) {
      out.body.push(K.cyl(rIso + 1.5, 0, hb, { seg: 32, open: true }).translate(x, 0, 0));          // стенка гнезда
      out.iso.push(K.corr(rIso).translate(x, 1.6, 0));
      out.iso.push(K.lathe([[rIso, 1.2], [rIso + 1.5, 1.2], [rIso + 1.5, 2.2], [rIso, 2.2]], { seg: 32 }).translate(x, 0, 0));   // сварной шов
    }
    // капилляры от мембран к ячейке
    for (const s2 of [-1, 1]) {
      const V = K.THREE.Vector3;
      out.oil.push({ geo: K.pipeAlong([new V(s2 * A / 2, 2.5, 0), new V(s2 * A / 2, yc - 8, 0), new V(s2 * 15, yc, 0), new V(s2 * 9.5, yc, 0)], 2.2, { bend: 6, seg: 10 }), mat: 'oil' });
    }
    // ячейка вдоль x: две чашки из керамики, внутри пластины и масло, посередине измерительная мембрана
    for (const s2 of [-1, 1]) out.cell.push(K.lathe([[0, 9.5], [13, 9.5], [15, 8], [15, 1.4], [13.6, 0.6], [0, 0.6]], { seg: 40 }).rotateZ(s2 < 0 ? Math.PI / 2 : -Math.PI / 2).translate(0, yc, 0));
    out.sens.push(K.membrane(13, 'x', [0, yc, 0]));
    for (const s2 of [-1, 1]) out.plates.push(K.cyl(11, -0.6, 0.6, { seg: 32, axis: 'x' }).translate(s2 * 6.5, yc, 0));
    out.fill.push(K.cyl(13.6, -7.5, 7.5, { seg: 32, axis: 'x' }).translate(0, yc, 0));
  } else {
    out.oil.push(K.cyl(2.2, 0, yc - 6, { seg: 12 }));
    out.cell.push(K.lathe([[0, -6], [12, -6], [13, -4.5], [13, 4.5], [12, 6], [0, 6]], { seg: 40 }).translate(0, yc, 0));
    out.sens.push(K.membrane(11, 'y', [0, yc + 6.5, 0]));
    out.plates.push(K.cyl(9, yc + 3.5, yc + 4.4, { seg: 28 }));
    out.fill.push(K.cyl(12, yc - 5, yc + 6.2, { seg: 28 }));
  }
  return out;
}
