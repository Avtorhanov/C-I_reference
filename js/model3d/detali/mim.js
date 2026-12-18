// Мембранный привод: начало — низ нижней чаши на оси штока, вверх — к верхней чаше. Мембрана зажата на высоте Hl.
export default function (P, K) {
  const { Rm, act, Hl, Hu, Rb, Rf, rpl, ya, xa } = P, ns = Math.max(1, Math.round(P.ns)), W = Rm + 4;
  const arc = (cx, cy, r, a0, a1, n = 8) => { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; };
  const rc = Math.min(Hl - 18, 30), rc2 = Math.min(Hu - 12, 34);
  const lower = [K.lathe([[9, 0], [Rb, 0], [Rb, 10], [Rb + 4, 12], ...arc(W - rc, 12 + rc, rc, -Math.PI / 2, 0), [W, Hl - 6], [Rf, Hl - 6], [Rf, Hl], [Rm + 1, Hl],
    ...arc(W - rc, 12 + rc, rc - 3, 0, -Math.PI / 2), [14, 15], [9, 12], [9, 0]], { seg: 72 })];
  const upper = [K.lathe([[Rm + 1, Hl], [Rf, Hl], [Rf, Hl + 6], [W, Hl + 6], ...arc(W - rc2, Hl + Hu - rc2, rc2, 0, Math.PI / 2), [16, Hl + Hu], [16, Hl + Hu + 8], [0, Hl + Hu + 8],
    [0, Hl + Hu - 3], ...arc(W - rc2, Hl + Hu - rc2, rc2 - 3, Math.PI / 2, 0), [Rm + 1, Hl]], { seg: 72 })];
  const nb = Math.max(8, Math.round(2 * Math.PI * (Rm + 9) / 55));
  const bolt = K.merge([K.cyl(3, Hl - 14, Hl + 14, { seg: 8 }), K.hex(10, Hl - 14, Hl - 6, { ch: 0.6 }), K.hex(10, Hl + 6, Hl + 14, { ch: 0.6 })]);
  const bolts = [K.merge(K.around(nb, a => bolt.clone().translate((Rm + 9) * Math.cos(a), 0, (Rm + 9) * Math.sin(a)), Math.PI / nb))];
  const diaphragm = [K.membrane(Rm + 1, 'y', [0, Hl, 0])];
  const plate = [K.lathe([[0, Hl + 0.5], [rpl, Hl + 0.5], [rpl, Hl + 3], [rpl - 4, Hl + 6.5], [16, Hl + 6.5], [14, Hl + 14], [0, Hl + 14]], { seg: 48 })];
  // пружины: винтовая линия от y0 до y1 на окружности rr
  const y0 = act == 0 ? Hl + 6.5 : 14, y1 = act == 0 ? Hl + Hu - 6 : Hl - 1, rsp = Rm * 0.15, turns = 6;
  const helix = () => { const pts = []; for (let i = 0; i <= turns * 14; i++) { const a = i / 14 * Math.PI * 2; pts.push(new K.THREE.Vector3(rsp * Math.cos(a), y0 + (y1 - y0) * i / (turns * 14), rsp * Math.sin(a))); } return K.pipeAlong(pts, 2.2, { bend: 0, seg: 6, steps: turns * 20 }); };
  const one = helix(), rr = ns === 1 ? 0 : Rm * 0.46;
  const springs = [K.merge(K.around(ns, a => one.clone().translate(rr * Math.cos(a), 0, rr * Math.sin(a)), Math.PI / 4))];
  // штуцер: от стенки чаши наружу до порта air
  const x0 = (act == 0 ? Rm - 3 : Rm + 1);
  const fitting = [K.merge([K.cyl(4.5, x0, xa - 10, { axis: 'x', seg: 16 }), K.hex(14, xa - 10, xa, { axis: 'x' })]).translate(0, ya, 0)];
  return { lower, upper, bolts, diaphragm, plate, springs, fitting };
}
