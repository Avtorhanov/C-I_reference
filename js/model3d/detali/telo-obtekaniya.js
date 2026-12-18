// Тело обтекания: призма вдоль −y от верхнего конца (y = ins, заделка в стенку) до нижнего (y = −h − ins);
// встречная грань смотрит в −x (навстречу потоку), сечение — трапеция с острыми кромками.
export default function (P, K) {
  const { db, h, ins } = P;
  const s = new K.THREE.Shape();
  s.moveTo(-db * 0.35, -db / 2); s.lineTo(db * 0.55, -db * 0.18); s.lineTo(db * 0.55, db * 0.18); s.lineTo(-db * 0.35, db / 2); s.lineTo(-db * 0.35, -db / 2);
  return { bluff: [K.slab(s, -h - ins, ins, { b: 0.4 })] };
}
