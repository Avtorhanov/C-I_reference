// Кронштейн: полка сверху в y = 0 (порт), плита сзади в z = −d, ребро под полкой.
export default function (P, K) {
  const { w, h, yc, d } = P, t = 8;
  const bracket = [K.merge([
    K.rbox(64, t, d + 34, 2).translate(0, -t / 2, (34 - d) / 2),
    K.rbox(w, h, t, 3).translate(0, yc, -d - t / 2),
    K.rbox(t, 46, d, 2).translate(0, -t - 23, -d / 2)
  ])];
  const s = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => K.lathe([[0, 0], [5.5, 0], [5.5, 2.5], [4.5, 3.5], [0, 3.5]], { axis: 'z', seg: 16 }).translate(x * (w / 2 - 12), yc + y * (h / 2 - 14), -d));
  return { bracket, screws: [K.merge(s)] };
}
