// Стойка вдоль +y: низ (y = 0) — фланец на приливе, верх (y = Ls) — втулка под горловину корпуса электроники.
export default function (P, K) {
  const { Ls, dn, rf } = P, rt = dn / 2, ri = Math.max(4.5, rt - 3), hf = 7, ht = 10;
  const tube = [K.lathe([[4.5, 0], [rf, 0], [rf, hf - 1.5], [rf - 1.5, hf], [rt + 3, hf], [rt, hf + 4], [rt, Ls - ht - 3], [21, Ls - ht], [21, Ls - 1], [20, Ls], [5, Ls], [5, Ls - ht], [ri, Ls - ht - 2], [ri, hf + 2], [4.5, hf], [4.5, 0]], { seg: 48 })];
  // винты между трубой и краем фланца
  const sr = (rt + 3 + rf) / 2, rv = Math.max(1, Math.min(2.8, (rf - rt - 3) / 2 - 0.3));
  const screws = [K.merge(K.around(4, a => K.lathe([[0, hf], [rv, hf], [rv, hf + 2.2], [rv * 0.8, hf + 2.8], [0, hf + 2.8]], { seg: 14 }).translate(sr * Math.cos(a), 0, sr * Math.sin(a)), Math.PI / 4))];
  const wires = [K.merge([-1, 1].map(s => K.cyl(1.3, 1, Ls - 2, { seg: 8 }).translate(s * 2.4, 0, 0)))];
  return { tube, screws, wires };
}
