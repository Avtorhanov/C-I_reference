// 3- и 5-вентильный блок: корпус y от −H до 0, отсечные вентили по бокам (ось x), уравнительные спереди (ось +z).
export default function (P, K) {
  const { n, A, B, H, D, ye, rp } = P;
  // вентиль вдоль +y от 0: крышка-шестигранник, сальниковая гайка, шток; рукоятка — отдельно (T-образная)
  const bonnet = () => K.merge([K.hex(22, 0, 10), K.cyl(7.5, 10, 16, { seg: 24 }), K.hex(13, 16, 21), K.cyl(3.5, 21, 30, { seg: 14 })]);
  const tee = () => K.merge([K.cyl(6, 27, 34, { seg: 18 }), K.cyl(3, -22, 22, { seg: 12, axis: 'x' }).translate(0, 31, 0),
    K.lathe([[0, -1], [3.6, -1], [3.6, 2], [0, 3]], { seg: 12, axis: 'x' }).translate(22, 31, 0), K.lathe([[0, 1], [3.6, 1], [3.6, -2], [0, -3]], { seg: 12, axis: 'x' }).translate(-22, 31, 0)]);
  const place = (g, dir, x, y, z) => {   // dir: '+x' | '-x' | '+z' | '-z'
    if (dir === '+x') g.rotateZ(-Math.PI / 2); else if (dir === '-x') g.rotateZ(Math.PI / 2);
    else if (dir === '+z') g.rotateX(Math.PI / 2); else if (dir === '-z') g.rotateX(-Math.PI / 2);
    return g.translate(x, y, z);
  };
  const body = [K.rbox(B, H, D, 3, 3).translate(0, -H / 2, 0)];
  // входы снизу: бобышки с резьбой
  for (const x of [-A / 2, A / 2]) body.push(K.lathe([[rp + 0.3, 0], [rp + 5, 0], [rp + 5, 4], [rp + 0.3, 4]], { seg: 28 }).translate(x, -H - 4, 0));
  const ch = (x, mat) => ({ geo: K.cyl(3, -H - 4, -0.2, { seg: 14 }).translate(x, 0, 0), mat });
  const channels = [ch(-A / 2, 'gasH'), ch(A / 2, 'gasL'), { geo: K.cyl(2.2, -A / 2, A / 2, { axis: 'x', seg: 12 }).translate(0, ye, D * 0.18), mat: 'oilFill' }];
  const out = {
    body, channels,
    valve_H: [place(K.merge([bonnet(), tee()]), '-x', -B / 2, ye, 0)],
    valve_L: [place(K.merge([bonnet(), tee()]), '+x', B / 2, ye, 0)]
  };
  if (n === 5) {
    out.eq_bonnet = [place(bonnet(), '+z', -14, ye, D / 2)];
    out.eq_handle = [place(tee(), '+z', -14, ye, D / 2)];
    out.eq2_bonnet = [place(bonnet(), '+z', 14, ye, D / 2)];
    out.eq2_handle = [place(tee(), '+z', 14, ye, D / 2)];
    out.vent = [place(K.merge([bonnet(), tee()]), '-z', 0, ye, -D / 2)];
  } else {
    out.eq_bonnet = [place(bonnet(), '+z', 0, ye, D / 2)];
    out.eq_handle = [place(tee(), '+z', 0, ye, D / 2)];
  }
  return out;
}
