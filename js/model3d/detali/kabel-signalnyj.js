// Кабель по точкам path (в мире: соединитель between ставится без поворота).
export default function (P, K) {
  const { path, r, bend } = P;
  if (!path || path.length < 2) return {};
  return { cable: [K.pipeAlong(path, r, { bend, seg: 12 })] };
}
