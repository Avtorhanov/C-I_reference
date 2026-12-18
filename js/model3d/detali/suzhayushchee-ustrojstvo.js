// Первичный элемент: поток по +x, начало — центр трубы. 405P / 405C — пластина с обоймой; Annubar — трубка поперёк.
export default function (P, K) {
  const { vid, ri, W, tp, rk, Dp, wT, rb, rh4, rc4, tx, hT, yA } = P;
  const out = { plate: [], tab: [], holder: [], taps: [], head: [] };
  const alongX = g => g.rotateZ(-Math.PI / 2);   // ось y → x
  if (vid < 2) {
    const R = rk - 1;
    if (vid === 0) out.plate.push(alongX(K.lathe([[rb, -tp / 2], [R, -tp / 2], [R, tp / 2], [rb, tp / 2], [rb, -tp / 2]], { seg: 72 })));
    else {
      const s = K.disc(R); for (let i = 0; i < 4; i++) { const a = 0.7854 + i * Math.PI / 2; s.holes.push(K.circle(rh4, rc4 * Math.cos(a), rc4 * Math.sin(a))); }
      // как в старом шаблоне: форма (u, v) → y = v, z = −u
      const g = new K.THREE.ExtrudeGeometry(s, { depth: tp, bevelEnabled: false, curveSegments: 32 }); g.translate(0, 0, -tp / 2); g.rotateY(Math.PI / 2);
      out.plate.push(g);
    }
    // хвостовик: наружу из обоймы наискосок (между отборами не мешает)
    const tab = K.merge([K.box(tp, 46, 30).translate(0, R + 21, 0)]); tab.rotateX(-1.05); out.tab.push(tab);
    // обойма: два кольца по сторонам пластины, на них бобышки отборов
    for (const s of [-1, 1]) {
      const x0 = s * tp / 2, x1 = s * W / 2;
      out.holder.push(alongX(K.lathe([[ri, Math.min(x0, x1)], [rk, Math.min(x0, x1)], [rk, Math.max(x0, x1)], [ri, Math.max(x0, x1)], [ri, Math.min(x0, x1)]], { seg: 72 })));
      out.holder.push(K.lathe([[2.6, rk - 6], [4.5, rk - 6], [4.5, rk + hT - 2], [3.6, rk + hT], [2.6, rk + hT]], { seg: 20 }).translate(s * tx, 0, 0));
      out.taps.push({ geo: K.cyl(2.6, ri, rk + hT, { seg: 12 }).translate(s * tx, 0, 0), mat: s < 0 ? 'gasH' : 'gasL' });
    }
  } else {
    // осредняющая трубка: ромбовидное тело поперёк трубы, отверстия спереди, головка снаружи
    const shape = new K.THREE.Shape(); const a = wT * 0.55, b = wT * 0.5;
    shape.moveTo(-a, 0); shape.lineTo(0, b); shape.lineTo(a * 0.6, b * 0.7); shape.lineTo(a * 0.6, -b * 0.7); shape.lineTo(0, -b); shape.lineTo(-a, 0);
    out.plate.push(K.slab(shape, -ri - 3, Dp / 2 + 4, { b: 0.6, curve: 4 }));
    for (const y of [-0.6, -0.2, 0.2, 0.6]) out.plate.push({ geo: K.cyl(2.2, 0, 2, { axis: 'x', seg: 12 }).translate(-a - 1.2, y * ri, 0), mat: 'black' });
    out.head.push(K.rbox(30, 34, 30, 3).translate(0, Dp / 2 + 21, 0));
    for (const s of [-1, 1]) {
      out.head.push(K.cyl(4.5, Dp / 2 + 38, yA, { seg: 20 }).translate(s * 8, 0, 0));
      out.taps.push({ geo: K.cyl(2.2, -ri * 0.6, yA, { seg: 10 }).translate(s * wT * 0.2, 0, 0), mat: s < 0 ? 'gasH' : 'gasL' });
    }
  }
  return out;
}
