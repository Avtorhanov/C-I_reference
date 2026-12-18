// Табличка в плоскости XY, смотрит по +z; начало — середина задней стороны.
export default function (P, K) {
  const { w, h, text, knopki } = P, th = knopki ? h * 0.62 : h;
  const ty = knopki ? h / 2 - th / 2 : 0;
  const face = K.rbox(w, th, 1.2, 0.5, 1).translate(0, ty, 0.6);
  const out = { plate: [{ geo: face, mat: 'label', text: text || '' }], rivets: [], buttons: [] };
  out.rivets.push(K.merge([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => K.lathe([[0, 0], [1.6, 0], [1.2, 0.8], [0, 1]], { seg: 10, axis: 'z' }).translate(a * (w / 2 - 3), ty + b * (th / 2 - 3), 1.2))));
  if (knopki) {
    out.buttons.push(K.merge([-9, 9].map(x => K.merge([K.cyl(5.5, 0, 1.5, { axis: 'z', seg: 20 }), K.cyl(4, 1.5, 4.5, { axis: 'z', seg: 20 })]).translate(x, -h / 2 + 6, 0))));
  }
  return out;
}
