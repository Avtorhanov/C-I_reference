// Индикатор: рамка и экран, смотрит по +z, начало — задняя сторона рамки.
export default function (P, K) {
  const { w, h } = P;
  const lcd = new K.THREE.PlaneGeometry(w * 0.86, h * 0.8); lcd.translate(0, 0, 5.05);
  return { frame: [K.rbox(w, h, 5, 1.5).translate(0, 0, 2.5)], lcd: [lcd] };
}
