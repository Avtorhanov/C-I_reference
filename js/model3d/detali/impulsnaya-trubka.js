// Импульсная трубка по точкам P.path (в осях сборки): трубка с гибами, среда, пробка, гайки на концах.
export default function (P, K) {
  const { d, s, t, bend } = P, pts = P.path || [];
  if (pts.length < 2) return {};
  const V = K.THREE.Vector3;
  // точка и направление на доле t длины ломаной
  const lens = []; let L = 0; for (let i = 1; i < pts.length; i++) { const l = pts[i].distanceTo(pts[i - 1]); lens.push(l); L += l; }
  let rest = L * t, i = 0; while (i < lens.length - 1 && rest > lens[i]) { rest -= lens[i]; i++; }
  const dir = pts[i + 1].clone().sub(pts[i]).normalize(), at = pts[i].clone().addScaledVector(dir, Math.min(rest, lens[i]));
  const seg = (a, b, r, sides = 14) => { const g = K.cyl(r, 0, a.distanceTo(b), { seg: sides }); g.applyQuaternion(new K.THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), b.clone().sub(a).normalize())); return g.translate(a.x, a.y, a.z); };
  const plug = seg(at.clone().addScaledVector(dir, -11), at.clone().addScaledVector(dir, 11), d / 2 - s + 0.4, 12);
  // гайки: шестигранник вдоль концевого участка
  const nut = (a, b) => { const n = b.clone().sub(a).normalize(), g = K.merge([K.hex(d + 8, 0, 12), K.cyl(d / 2 + 1.4, 12, 16, { seg: 16 })]);
    g.applyQuaternion(new K.THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), n)); return g.translate(a.x, a.y, a.z); };
  return {
    tube: [K.pipeAlong(pts, d / 2, { bend, seg: 14 })],
    fluid: [K.pipeAlong(pts, d / 2 - s, { bend, seg: 10 })],
    plug: [plug],
    nuts: [K.merge([nut(pts[0], pts[1]), nut(pts[pts.length - 1], pts[pts.length - 2])])]
  };
}
