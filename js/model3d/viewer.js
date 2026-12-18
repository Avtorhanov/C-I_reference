/* 3D-просмотр прибора по шаблону формы (js/model3d/shablony/*.json).
 * Шаблон — данные: параметры с размерами, детали из простых тел, смещения для разнесённого вида. Размеры в шаблоне —
 * выражения от параметров («B + 34», «Hf + Hm/2»). Код здесь общий для всех шаблонов; под прибор пишется только JSON.
 * Детали: цилиндр (cyl), кольцо (ring), коробка (box), коробка со скруглёнными рёбрами (rbox), тело вращения по профилю
 * (lathe), фланец с отверстиями под болты и уплотнительной поверхностью (flange), шпильки с гайками по окружности (studs),
 * кабельный ввод (gland), табличка с надписью (tag), стрелка направления потока (arrow), труба по точкам (tube), мембрана
 * плоская (disk) и гофрированная (corr), болт, вентиль, диафрагма с отверстием (orifice), пластина с отверстиями (plate),
 * призма (prism), шар (sphere).
 * Сборка:
 *  - «when» — деталь строится при выполнении условия (варианты конструкции: исполнение, вид сенсора, число лучей);
 *  - «repeat» — деталь повторяется столько раз, сколько даёт выражение (число лучей, болтов, кабельных вводов из
 *    документа); номер повтора — переменная k; boff(k, n, zc) — смещение k-го луча из n от оси (доля радиуса);
 *  - «cutaway» — передняя половина детали снята всегда; «window» — снят только участок спереди |x| < window
 *    (окно в корпусе: фланцы целые, внутри видно лучи и поток);
 *  - «rot» — поворот детали, градусы [x, y, z];
 *  - «explode» — смещение в разнесённом виде; у детали без него смещение считается само: от центра сборки
 *    к центру детали (крышки уходят вперёд, сенсор вниз, фланцы в стороны). «autoExplode»: false в шаблоне — выключить;
 *  - «paint» в шаблоне — параметр цвета корпуса (берётся по картинке документа, см. js/biblioteka.js docPictures);
 *  - build(tpl, values, { names }) — names: деталь → { name, src } из рисунков документа (подписи и сведения по документу).
 * Анимации: поток (через одно или несколько отверстий, вокруг осредняющей трубки, вихревая дорожка Кармана),
 * ультразвуковые импульсы по лучам (beam), газ снаружи и внутри сенсора (gas), ИК-луч (ray), нагрев элемента (glow).
 * С 18.12 — библиотека деталей (js/model3d/detali.js, detali/*): шаблон с полем «assembly» собирается из деталей по портам,
 * у каждой части детали своя запись (pick — деталь шаблона из «as»), подвижные части (moves) — те же расчёты (sim).
 * Картинка: освещение окружения (RoomEnvironment + PMREM), MeshPhysicalMaterial, мягкая тень под прибором, контур
 * выбранной детали (OutlinePass). Облегчённый режим (слабое устройство, ?lite=1 или мало кадров) — без контура,
 * MeshStandardMaterial и меньший буфер.
 * Режим «Схема» (setScheme): та же сцена, те же детали и тот же расчёт, но ортографическая камера строго по оси (вид спереди,
 * сбоку или сверху — scheme.view шаблона), сечение по средней плоскости (scheme.cut), плоская заливка по виду материала
 * со штриховкой среза, контуры деталей (рёбра EdgesGeometry ~25° и линия сечения) и подписи с выносками на светлом фоне.
 * Детали из scheme.hide на схеме не показываются, из scheme.show — видны целиком, без сечения.
 * Приёмы просмотра (разнесённый вид, разрез, рентген, подписи) — по мотивам machine-skill (MIT, AirsupHQ),
 * код свой. three.js r170 лежит в js/vendor/three — без сети. */
import * as THREE from '../vendor/three/three.module.min.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { RoomEnvironment } from '../vendor/three/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from '../vendor/three/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/jsm/postprocessing/RenderPass.js';
import { OutlinePass } from '../vendor/three/jsm/postprocessing/OutlinePass.js';
import { OutputPass } from '../vendor/three/jsm/postprocessing/OutputPass.js';
import { dpProfile, dpLoss, VENA_D } from './sim/raschet.js';
import { resolve, geometryOf, pickOf, templateScope } from './detali.js';

/* Единая палитра всех шаблонов (17.12): по цвету видно, что это за часть, в любом приборе.
 * среда — голубой; давление выше («+») — оранжевый, ниже («−») — синий; металл — серый; чувствительный элемент — янтарный;
 * заполняющая жидкость — масло; электроника — зелёная плата; сигнал 4–20 мА — светло-зелёный; нагрев — красно-оранжевый;
 * газ — салатовый; ультразвук — бирюзовый; выбранная деталь — голубая подсветка, неисправность — красная. */
export const PAL = {
  medium: 0x4fc3ff, pHi: 0xff8a5c, pLo: 0x5c7cff, metal: 0xa9b4c2, sense: 0xffc233, oil: 0xf0a24a,
  electronics: 0x1f8a55, signal: 0x46d47a, heat: 0xff5a1a, gas: 0xb8f25a, ultrasound: 0x7fe3ff, ir: 0xff6a3d,
  select: 0x39c6ff, fault: 0xff3b2f, focus: 0xf0a24a
};
const css = h => '#' + h.toString(16).padStart(6, '0');
// подвижные части показывающего манометра (js/model3d/detali: trubka-burdona, silfon, peredatochnyj-mekhanizm, cifferblat-strelka)
const GAUGE_SIMS = new Set(['gaugeTube', 'gaugeBellows', 'gaugeLink', 'gaugeSector', 'gaugeNeedle']);

const MATS = {
  steel:    { color: 0xb3bdc9, metalness: 0.8,  roughness: 0.34 },
  steelHi:  { color: 0xdfe5ec, metalness: 0.9,  roughness: 0.2 },
  cast:     { color: 0xb9c0c8, metalness: 0.65, roughness: 0.52 },
  pipe:     { color: 0x7d8896, metalness: 0.6,  roughness: 0.48 },
  paint:    { color: 0x3d6fa8, metalness: 0.15, roughness: 0.42 },
  handle:   { color: 0x2b3440, metalness: 0.3,  roughness: 0.5 },
  handleEq: { color: 0xd9a33a, metalness: 0.3,  roughness: 0.45 },
  black:    { color: 0x23282f, metalness: 0.1,  roughness: 0.6 },
  rubber:   { color: 0x15191e, metalness: 0,    roughness: 0.9 },
  plastic:  { color: 0x2f3946, metalness: 0.05, roughness: 0.6 },
  ptfe:     { color: 0xf1efe8, metalness: 0,    roughness: 0.55 },
  brass:    { color: 0xd2ad55, metalness: 0.9,  roughness: 0.28 },
  pcb:      { color: PAL.electronics, metalness: 0.1, roughness: 0.55 },
  lcd:      { color: 0xffffff, metalness: 0,    roughness: 0.9 },
  label:    { color: 0xe9eef5, metalness: 0.2,  roughness: 0.5 },
  arrow:    { color: 0xd9342b, metalness: 0.1,  roughness: 0.5 },
  glass:    { color: 0xc9defa, metalness: 0,    roughness: 0.04, transparent: true, opacity: 0.2 },
  cell:     { color: 0xe7e2d6, metalness: 0.05, roughness: 0.45 },
  oil:      { color: PAL.oil, metalness: 0,    roughness: 0.4, emissive: 0x4a2a05 },
  oilFill:  { color: PAL.oil, metalness: 0,    roughness: 0.3, emissive: 0x3a2004, transparent: true, opacity: 0.38 },
  sense:    { color: PAL.sense, metalness: 0.45, roughness: 0.3, emissive: 0x3a2a00 },
  gasH:     { color: PAL.pHi, metalness: 0,    roughness: 0.6, emissive: 0x3a1206 },
  gasL:     { color: PAL.pLo, metalness: 0,    roughness: 0.6, emissive: 0x08123a },
  plug:     { color: 0x4a3524, metalness: 0,    roughness: 0.95 },
  beam:     { color: PAL.ultrasound, metalness: 0,    roughness: 0.3, emissive: 0x2a8fb0, transparent: true, opacity: 0.55 },
  ir:       { color: 0xff6a3d, metalness: 0,    roughness: 0.3, emissive: 0xb0301a, transparent: true, opacity: 0.6 },
  heat:     { color: PAL.heat, metalness: 0.2,  roughness: 0.4, emissive: 0x5a1a05 },
  lamp:     { color: 0xfff1c2, metalness: 0,    roughness: 0.2, emissive: 0xffc25a },
  uv:       { color: 0xd9c8ff, metalness: 0,    roughness: 0.2, emissive: 0x7a4dff },
  mirror:   { color: 0xe8edf3, metalness: 0.95, roughness: 0.08 },
  mesh:     { color: 0x8c96a3, metalness: 0.6,  roughness: 0.75 },
  bead:     { color: 0x5a3c2a, metalness: 0.1,  roughness: 0.6 },
  beadRef:  { color: 0x3a3f46, metalness: 0.1,  roughness: 0.6 },
  liquid:   { color: 0x3f86c9, metalness: 0,    roughness: 0.2, transparent: true, opacity: 0.18 },
  yellow:   { color: 0xe8b62c, metalness: 0.25, roughness: 0.45 },
  led:      { color: PAL.signal, metalness: 0,    roughness: 0.4, emissive: 0x1c7a3c },
  electrolyte: { color: 0xd9b25c, metalness: 0, roughness: 0.3, transparent: true, opacity: 0.45 }
};
// добавки MeshPhysicalMaterial: лак на окрашенном литье, блик стекла и керамики
const PHYS = {
  paint: { clearcoat: 0.55, clearcoatRoughness: 0.28 },
  glass: { ior: 1.5, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.02 },
  cell: { clearcoat: 0.4, clearcoatRoughness: 0.3 },
  label: { clearcoat: 0.3, clearcoatRoughness: 0.4 },
  handleEq: { clearcoat: 0.5, clearcoatRoughness: 0.3 },
  black: { clearcoat: 0.15, clearcoatRoughness: 0.6 }
};
// облегчённый режим: ?lite=1, toir-3d-lite в хранилище, мало ядер или памяти; при малом числе кадров включается сам
function liteWanted() {
  try { if (/[?&]lite=1/.test(location.search) || localStorage.getItem('toir-3d-lite') === '1') return true; } catch (e) {}
  const n = navigator.hardwareConcurrency || 8, mem = navigator.deviceMemory || 8;
  return n <= 4 || mem <= 2;
}
// цвета корпуса (параметр шаблона «paint»): номер — как в выборе на вкладке «Размеры»
export const PAINTS = [[0x2f62b0, 'синий'], [0xe0b02a, 'жёлтый'], [0xbfc7d0, 'серый металл'], [0xb63a32, 'красный'], [0x3f8a55, 'зелёный'], [0x2a2f36, 'чёрный'], [0xe0782a, 'оранжевый'], [0xe6eaee, 'белый']];

// смещение k-го луча из n от оси трубы, доля радиуса: снизу вверх (путь 1 — нижний). 2 и 3 луча — на ±zc,
// больше — по узлам Чебышёва (так ставят лучи многолучевых расходомеров; для своего прибора — не проверено)
export function boff(k, n, zc) {
  n = Math.max(1, Math.round(n)); zc = zc ?? 0.5;
  if (n === 1) return 0;
  if (n === 2) return k ? zc : -zc;
  if (n === 3) return [-zc, 0, zc][k] ?? 0;
  return -Math.cos((k + 1) * Math.PI / (n + 1));
}

export function createViewer({ canvas, labels }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  let lite = liteWanted();
  // Ограничение размера буфера сохраняет чёткость на телефоне без 4K-буфера на планшете.
  const pixelRatio = (w, h) => Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2, Math.sqrt((lite ? 1400000 : 2400000) / Math.max(1, w * h)));
  renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 1, 10000);
  // «Схема»: своя ортографическая камера (сдвиг и масштаб без вращения); cam — та, которой рисуем сейчас
  const ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10000);
  let cam = camera;
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.rotateSpeed = 0.8;
  // освещение окружения: комната RoomEnvironment → PMREM (один раз), плюс ключевой и контровой свет
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
  scene.environmentIntensity = 0.85;
  scene.add(new THREE.HemisphereLight(0xdfeaff, 0x1a2230, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(300, 500, 400); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ab8ff, 0.7); rim.position.set(-400, 200, -300); scene.add(rim);
  // мягкая тень под прибором: пятно с размытыми краями по следу сборки (дёшево: одна плоскость)
  const shadow = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
    m.renderOrder = -1; m.userData.noPick = true; scene.add(m); return { m, y0: 0, y1: 0 };
  })();
  // контур выбранной детали: постобработка включается только пока деталь выбрана (и не в облегчённом режиме)
  let composer = null, outline = null;
  function ensureComposer() {
    if (composer) return composer;
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    outline = new OutlinePass(new THREE.Vector2(canvas.clientWidth || 1, canvas.clientHeight || 1), scene, camera);
    outline.visibleEdgeColor.setHex(PAL.select); outline.hiddenEdgeColor.setHex(0x1d5f80);
    outline.edgeStrength = 4; outline.edgeThickness = 1.2; outline.edgeGlow = 0;
    composer.addPass(outline); composer.addPass(new OutputPass());
    composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(canvas.clientWidth || 1, canvas.clientHeight || 1);
    return composer;
  }

  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.5);   // оставляет z ≤ 0,5: передняя половина снята
  const root = new THREE.Group(); scene.add(root);
  let parts = [];        // { id, pick, group, home, ex, sim, shell, meshes, center, win }
  let byPick = new Map(); // pick → { name, info, search, label, items: [] }
  let explodeT = 0, explodeTo = 0, cut = false, xray = false, showLabels = false;
  let isolated = null, selected = null, faultParts = new Set(), faultRecs = new Set(), focusSet = new Set();
  let lcdCanvas = null, lcdTex = null, lcdText = '', lcdMax = 4;
  let flow = null, flowSpeed = 0, defl = 0, eqOpen = false, plugs = { H: false, L: false };
  let beams = [], gas = null, rays = [], vort = null;
  let curValues = {}, curTpl = null, paintHex = null, docNames = {}, assembly = [];
  const S = { beams: [], gasOut: 0, gasIn: 0, ir: 1, heat: 0, vortexF: 0, clog: 0 };   // состояние анимаций от стенда
  // подвижные части деталей по именам расчёта (18.12, регулирующий клапан): setSim({ mv: { stroke: 0…1, … } }) —
  // ход штока, поворот рычага и стрелок, сжатие пружин, прогиб мембраны, поток по пути (kind slide/turn/squash/bulge/stream)
  const MV = {};
  let home = null;
  // принцип работы (17.12): шаг из tpl.principle — детали в фокусе (остальное почти прозрачно), метки, график давления
  let prin = null, prinRaw = null, lastSc = null;
  let recirc = null, txs = { txA: [], txB: [] }, vflash = 0, heatRec = null, probeRec = null;
  let pinsEl = null, chartEl = null, chartT = 0, onScreen = true, insetTop = 0, insetBot = 0, insetManual = false;
  // поля кадра по панелям сцены: низ ряда кнопок вида сверху, верх показания тока снизу
  function autoInset() {
    const st = canvas.parentElement; if (!st || !st.getBoundingClientRect) return;
    const sr = st.getBoundingClientRect(), vt = st.querySelector('.vtools'), ro = st.querySelector('.readout');
    insetTop = vt && vt.offsetHeight ? Math.max(0, Math.round(vt.getBoundingClientRect().bottom - sr.top + 4)) : 0;
    insetBot = ro && ro.offsetHeight && !ro.hidden ? Math.max(0, Math.round(sr.bottom - ro.getBoundingClientRect().top + 4)) : 0;
    const bar = st.querySelector('#slice');
    if (bar?.offsetHeight) insetTop = Math.max(insetTop, bar.offsetTop + bar.offsetHeight + 4);
  }
  const api = { onPick: null };
  const V0 = new THREE.Vector3();

  /* ---------- сборка из шаблона ---------- */
  function scopeOf(tpl, values) { return templateScope(tpl, values, { boff, k: 0 }); }
  function ev(x, sc) {
    if (typeof x === 'number') return x;
    if (typeof x === 'boolean') return x ? 1 : 0;
    const keys = Object.keys(sc);
    // выражения — только из своих шаблонов в репозитории
    return Number(new Function(...keys, `return (${x});`)(...keys.map(k => sc[k])));
  }
  const vec = (a, sc) => new THREE.Vector3(ev(a[0], sc), ev(a[1], sc), ev(a[2], sc));
  // текст надписи: {maker} → значение текстового параметра (или его значение по умолчанию)
  function textOf(t) {
    return String(t || '').replace(/\{(\w+)\}/g, (_, id) => {
      const v = curValues[id] ?? (curTpl.params.find(p => p.id === id) || {}).def;
      return v === undefined || v === null ? '' : String(v);
    });
  }

  function material(name) {
    const base = Object.assign({}, MATS[name] || MATS.steel);
    if (name === 'paint' && paintHex !== null) { base.color = paintHex; if (paintHex === PAINTS[2][0]) { base.metalness = 0.55; base.roughness = 0.4; } }
    const m = lite ? new THREE.MeshStandardMaterial(base) : new THREE.MeshPhysicalMaterial(Object.assign(base, PHYS[name] || {}));
    if (name === 'lcd') {
      if (!lcdCanvas) { lcdCanvas = document.createElement('canvas'); lcdCanvas.width = 256; lcdCanvas.height = 150; lcdTex = new THREE.CanvasTexture(lcdCanvas); lcdTex.colorSpace = THREE.SRGBColorSpace; }
      m.map = lcdTex; m.emissive = new THREE.Color(0x223322); m.emissiveMap = lcdTex; m.emissiveIntensity = 0.6;
    }
    m.userData.base = { transparent: !!m.transparent, opacity: m.opacity, emissive: m.emissive.clone(), emissiveIntensity: m.emissiveIntensity };
    m.userData.kind = MATS[name] ? name : 'steel';   // вид материала — для плоской заливки «Схемы»
    return m;
  }
  function orient(geo, axis) {
    if (axis === 'x') geo.rotateZ(-Math.PI / 2);
    else if (axis === 'z') geo.rotateX(Math.PI / 2);
    return geo;
  }
  // геометрия, собранная «вверх по y», — сдвиг вдоль оси, разворот (dir −1) и поворот на ось детали
  function bake(geo, y, axis, dir) { geo.translate(0, y, 0); if (dir < 0) geo.rotateZ(Math.PI); return orient(geo, axis); }
  // плоская форма в XY, вытянутая по z на h и повёрнутая так, чтобы z смотрела по оси детали
  function extrudeOn(shape, h, axis, opts) {
    const g = new THREE.ExtrudeGeometry(shape, Object.assign({ depth: h, bevelEnabled: false, curveSegments: 36 }, opts || {}));
    g.translate(0, 0, -h / 2);
    if (axis === 'x') g.rotateY(Math.PI / 2); else if (axis === 'y') g.rotateX(-Math.PI / 2);
    return g;
  }
  const circle = (r, x = 0, y = 0, cw = false) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, Math.PI * 2, cw); return p; };
  function tagTexture(text, w, h) {
    const c = document.createElement('canvas'), W = 512, H = Math.max(64, Math.round(512 * h / Math.max(1, w)));
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#eef2f6'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#1f3d6b'; g.lineWidth = Math.max(4, H * 0.05); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, W - g.lineWidth, H - g.lineWidth);
    const lines = textOf(text).split('\n').map(s => s.trim()).filter(Boolean).slice(0, 3);
    g.fillStyle = '#1f3d6b'; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((s, i) => {
      const big = i === 0, size = Math.min(H / (lines.length + (big ? 0.4 : 0.9)), big ? 150 : 70);
      g.font = `${big ? 800 : 600} ${Math.round(size)}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
      let fs = size; while (g.measureText(s).width > W * 0.9 && fs > 10) { fs *= 0.92; g.font = `${big ? 800 : 600} ${Math.round(fs)}px system-ui, sans-serif`; }
      g.fillText(s, W / 2, H * (i + 0.5) / lines.length);
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  /* шкала показывающего прибора на круге (CircleGeometry, uv по кругу): { lo, hi, unit, sweep — угол шкалы, град.,
   * cls — класс точности (текст), title } — штрихи, числа, единица; круглые числа делений подбираются сами */
  function dialTexture(d) {
    const c = document.createElement('canvas'), W = 1024, cx = W / 2; c.width = c.height = W;
    const g = c.getContext('2d'), lo = Number(d.lo) || 0, hi = Number(d.hi) > lo ? Number(d.hi) : lo + 1, sw = (Number(d.sweep) || 270) * Math.PI / 180;
    g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, W, W);
    const span = hi - lo, raw = span / 8, p10 = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * p10).find(x => span / x <= 10) || 10 * p10, minor = /^2\.?5/.test(String(step / p10)) ? 5 : String(step / p10)[0] === '2' ? 4 : 5;
    const ang = v => Math.PI / 2 + sw / 2 - sw * (v - lo) / span, R = W * 0.4;
    g.strokeStyle = '#1b2026'; g.lineCap = 'butt';
    g.lineWidth = 5; g.beginPath(); g.arc(cx, cx, R, -ang(lo), -ang(hi)); g.stroke();
    // отметки — кратные цене деления, числа — кратные шагу (ноль шкалы −1,6…1,6 — на отметке с числом)
    const dv = step / minor, i0 = Math.ceil(lo / dv - 1e-6), i1 = Math.floor(hi / dv + 1e-6);
    for (let i = i0; i <= i1; i++) {
      const v = i * dv, a = ang(v), j = ((i % minor) + minor) % minor, big = j === 0, mid = !big && minor % 2 === 0 && j === minor / 2, L = big ? 52 : mid ? 36 : 24;
      g.lineWidth = big ? 7 : 3; g.beginPath(); g.moveTo(cx + R * Math.cos(a), cx - R * Math.sin(a)); g.lineTo(cx + (R - L) * Math.cos(a), cx - (R - L) * Math.sin(a)); g.stroke();
      if (big) {
        const t = String(+v.toFixed(6)).replace('.', ',');
        g.fillStyle = '#1b2026'; g.font = `600 ${t.length > 4 ? 52 : 64}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(t, cx + (R - 100) * Math.cos(a), cx - (R - 100) * Math.sin(a));
      }
    }
    g.fillStyle = '#1b2026'; g.textAlign = 'center';
    g.font = '700 76px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'; g.fillText(textOf(d.unit || ''), cx, cx + R * 0.42);
    g.font = '500 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    if (d.cls) g.fillText(textOf(d.cls), cx, cx + R * 0.66);
    if (d.title) g.fillText(textOf(d.title).slice(0, 24), cx, cx - R * 0.34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  // ось детали может быть выражением («housing == 1 ? 'y' : 'z'») — тогда вычисляется
  function axisOf(a, sc) {
    if (a === undefined || a === 'x' || a === 'y' || a === 'z') return a;
    const keys = Object.keys(sc), v = String(new Function(...keys, `return (${a});`)(...keys.map(k => sc[k])));
    return v === 'x' || v === 'y' || v === 'z' ? v : undefined;
  }
  function meshesFor(p0, sc) {
    const p = p0.axis !== undefined ? Object.assign({}, p0, { axis: axisOf(p0.axis, sc) }) : p0;
    const out = [];
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, material(mat)); out.push(m); return m; };
    switch (p.kind) {
      case 'cyl': {   // open: без торцов (корпус, в который заглядывают через окно); dir — ось по направлению
        const r = ev(p.r, sc), h = ev(p.h, sc), r2 = p.r2 !== undefined ? ev(p.r2, sc) : r;
        const g = new THREE.CylinderGeometry(r2, r, h, p.seg ? ev(p.seg, sc) : r > 30 ? 56 : 32, 1, !!p.open);
        if (p.dir) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec(p.dir, sc).normalize()));
        else orient(g, p.axis);
        const m = add(g, p.mat);
        if (p.open) m.userData.double = true; break;
      }
      case 'sphere': add(new THREE.SphereGeometry(ev(p.r, sc), 20, 14), p.mat); break;
      case 'plate': {   // пластина с отверстиями: n отверстий радиуса rh на окружности rc (n = 1, rc = 0 — одно по центру)
        const R = ev(p.r, sc), h = ev(p.h, sc), n = Math.round(ev(p.holes.n, sc)), rc = ev(p.holes.rc, sc), rh = ev(p.holes.rh, sc), rot = ev(p.holes.rot || 0, sc);
        const shape = new THREE.Shape(); shape.absarc(0, 0, R, 0, Math.PI * 2, false);
        for (let i = 0; i < n; i++) { const a = rot + i * Math.PI * 2 / n; shape.holes.push(circle(rh, rc * Math.cos(a), rc * Math.sin(a), true)); }
        add(extrudeOn(shape, h, p.axis), p.mat); break;
      }
      case 'prism': {   // призма: многоугольник [[x, z]…] вытянут по высоте h (ось y)
        const pts = p.shape.map(a => new THREE.Vector2(ev(a[0], sc), -ev(a[1], sc))), h = ev(p.h, sc);
        const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: h, bevelEnabled: false }); g.translate(0, 0, -h / 2); g.rotateX(-Math.PI / 2);
        add(g, p.mat); break;
      }
      case 'ring': {  // кольцо: крышка с окном
        const r = ev(p.r, sc), ri = ev(p.ri, sc), h = ev(p.h, sc);
        const pr = [[ri, -h / 2], [r, -h / 2], [r, h / 2], [ri, h / 2], [ri, -h / 2]].map(([x, y]) => new THREE.Vector2(x, y));
        add(orient(new THREE.LatheGeometry(pr, 56), p.axis), p.mat); break;
      }
      case 'lathe': {   // тело вращения: профиль [[радиус, координата вдоль оси]…]
        const pr = p.profile.map(a => new THREE.Vector2(Math.max(0, ev(a[0], sc)), ev(a[1], sc)));
        const m = add(orient(new THREE.LatheGeometry(pr, p.seg ? ev(p.seg, sc) : 56), p.axis), p.mat); m.userData.double = true; break;
      }
      case 'rbox': {   // коробка со скруглёнными рёбрами: size [x, y, z], rad — радиус скругления
        const [w, h, d] = p.size.map(x => ev(x, sc)), rr = Math.max(0.5, Math.min(p.rad !== undefined ? ev(p.rad, sc) : Math.min(w, h) * 0.12, w / 2 - 0.5, h / 2 - 0.5));
        const bev = Math.min(rr * 0.5, d / 4), s = new THREE.Shape(), x0 = -w / 2 + bev, y0 = -h / 2 + bev, x1 = w / 2 - bev, y1 = h / 2 - bev, r = Math.max(0.3, rr - bev);
        s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r); s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
        s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
        const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * bev, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 6 });
        g.translate(0, 0, -(d - 2 * bev) / 2);
        add(g, p.mat); break;
      }
      case 'flange': {   // фланец: r — наружный, ri — проход, h — толщина, n отверстий rh на окружности rb, уплотнительная поверхность rf × hf со стороны face (−1/+1)
        const R = ev(p.r, sc), ri = ev(p.ri, sc), h = ev(p.h, sc), n = Math.round(ev(p.n ?? 8, sc)), rb = ev(p.rb ?? (R + ri) / 2, sc), rh = ev(p.rh ?? Math.max(3, (R - ri) * 0.1), sc);
        const s = new THREE.Shape(); s.absarc(0, 0, R, 0, Math.PI * 2, false); s.holes.push(circle(ri, 0, 0, true));
        for (let i = 0; i < n; i++) { const a = Math.PI / n + i * Math.PI * 2 / n; s.holes.push(circle(rh, rb * Math.cos(a), rb * Math.sin(a), true)); }
        add(extrudeOn(s, h, p.axis || 'x'), p.mat);
        const rf = p.rf !== undefined ? ev(p.rf, sc) : Math.max(ri + 4, rb - rh - 4), hf = p.hf !== undefined ? ev(p.hf, sc) : 2, face = p.face !== undefined ? ev(p.face, sc) : -1;
        if (hf > 0 && rf > ri) {
          const y0 = face * h / 2, pr = [[ri, y0], [rf, y0], [rf, y0 + face * hf], [ri, y0 + face * hf], [ri, y0]].map(([x, y]) => new THREE.Vector2(x, y));
          add(orient(new THREE.LatheGeometry(pr, 56), p.axis || 'x'), p.mat);
        }
        break;
      }
      case 'studs': {   // шпильки с гайками по окружности rb: n штук, длина h, радиус r, ось axis
        const n = Math.round(ev(p.n, sc)), rb = ev(p.rb, sc), r = ev(p.r, sc), h = ev(p.h, sc), ax = p.axis || 'x', nh = r * 1.6;
        for (let i = 0; i < n; i++) {
          const a = Math.PI / n + i * Math.PI * 2 / n, u = rb * Math.cos(a), v = rb * Math.sin(a);
          const place = g => { if (ax === 'x') g.translate(0, u, v); else if (ax === 'y') g.translate(u, 0, v); else g.translate(u, v, 0); return g; };
          add(place(orient(new THREE.CylinderGeometry(r, r, h, 12), ax)), p.mat);
          for (const sgn of [-1, 1]) add(place(bake(new THREE.CylinderGeometry(r * 1.75, r * 1.75, nh, 6), sgn * (h / 2 - nh / 2 - r * 0.6), ax, 1)), p.mat);
        }
        break;
      }
      case 'gland': {   // кабельный ввод: гайка-шестигранник, корпус, купол уплотнения; ось axis, dir — наружу
        const r = ev(p.r, sc), h = ev(p.h ?? r * 2.4, sc), ax = p.axis || 'x', dir = p.dir !== undefined ? ev(p.dir, sc) : 1;
        add(bake(new THREE.CylinderGeometry(r * 1.05, r * 1.05, h * 0.22, 20), h * 0.11, ax, dir), 'steelHi');                 // резьба в корпусе
        add(bake(new THREE.CylinderGeometry(r * 1.45, r * 1.45, h * 0.28, 6), h * 0.36, ax, dir), p.mat || 'black');            // гайка
        add(bake(new THREE.CylinderGeometry(r * 1.2, r * 1.32, h * 0.3, 6), h * 0.65, ax, dir), p.mat || 'black');              // корпус ввода
        const dome = new THREE.SphereGeometry(r * 1.05, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.55, 1);
        add(bake(dome, h * 0.8, ax, dir), p.mat || 'black');
        if (p.cable) add(bake(new THREE.CylinderGeometry(r * 0.55, r * 0.55, h * 1.2, 12), h * 1.35, ax, dir), 'rubber');
        break;
      }
      case 'tag': {   // табличка с надписью: size [ширина, высота], смотрит по +z; text — «{maker}\n{model}»
        const w = ev(p.size[0], sc), h = ev(p.size[1], sc);
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1.2), material('label'));
        m.material.map = tagTexture(p.text, w, h); m.material.needsUpdate = true; out.push(m); break;
      }
      case 'arrow': {   // стрелка направления потока: длина L по +x, ширина W, смотрит по +z
        const L = ev(p.L, sc), W = ev(p.W ?? L * 0.3, sc), s = new THREE.Shape();
        s.moveTo(-L / 2, -W * 0.22); s.lineTo(L * 0.18, -W * 0.22); s.lineTo(L * 0.18, -W / 2); s.lineTo(L / 2, 0); s.lineTo(L * 0.18, W / 2); s.lineTo(L * 0.18, W * 0.22); s.lineTo(-L / 2, W * 0.22); s.lineTo(-L / 2, -W * 0.22);
        add(extrudeOn(s, 1.4, 'z'), p.mat || 'arrow'); break;
      }
      case 'orifice': {   // диафрагма: пластина с отверстием rb, фаска на выходе (по оси +)
        const R = ev(p.r, sc), rb = ev(p.rb, sc), h = ev(p.h, sc), ch = p.square ? 0 : Math.min(h * 0.7, (R - rb) * 0.3);   // square — прямоугольная кромка
        const pr = [[rb, -h / 2], [R, -h / 2], [R, h / 2], [rb + ch, h / 2], [rb, h / 2 - ch], [rb, -h / 2]].map(([x, y]) => new THREE.Vector2(x, y));
        add(orient(new THREE.LatheGeometry(pr, 64), p.axis), p.mat); break;
      }
      case 'box': {
        const s = p.size.map(x => ev(x, sc));
        add(new THREE.BoxGeometry(s[0], s[1], s[2]), p.mat); break;
      }
      case 'tube': {
        const pts = p.path.map(a => vec(a, sc));
        const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.2);
        add(new THREE.TubeGeometry(curve, 80, ev(p.r, sc), 14, false), p.mat); break;
      }
      case 'disk': {   // плоская мембрана с кольцами — чтобы её можно было прогнуть
        const g = new THREE.RingGeometry(0.01, ev(p.r, sc), 40, 10);
        if (p.axis === 'x') g.rotateY(Math.PI / 2); else if (p.axis === 'y') g.rotateX(-Math.PI / 2);
        g.userData.base = g.attributes.position.array.slice(); g.userData.r = ev(p.r, sc); g.userData.axis = p.axis || 'z';
        const m = add(g, p.mat); m.material.side = THREE.DoubleSide; break;
      }
      case 'corr': {   // гофрированная разделительная мембрана
        const R = ev(p.r, sc), pts = [];
        for (let i = 0; i <= 40; i++) { const r = R * i / 40; pts.push(new THREE.Vector2(r, 0.7 * Math.sin(r * 1.3) * (1 - (r / R) ** 4))); }
        const m = add(new THREE.LatheGeometry(pts, 40), p.mat); m.material.side = THREE.DoubleSide; break;
      }
      case 'bolt': {
        const r = ev(p.r, sc), h = ev(p.h, sc);
        const head = add(new THREE.CylinderGeometry(r * 1.75, r * 1.75, r * 1.2, 6), p.mat); head.position.y = -r * 0.6;
        const shaft = add(new THREE.CylinderGeometry(r, r, h, 16), p.mat); shaft.position.y = h / 2;
        break;
      }
      case 'handle': {   // шток вентиля и Т-образная рукоятка
        const dir = p.dir || 1, L = 22, ax = p.axis === 'x' ? 'x' : 'z';
        const stem = add(orient(new THREE.CylinderGeometry(4, 4, L, 16), p.axis), 'steelHi'); stem.position[ax] = dir * L / 2;
        const hub = add(orient(new THREE.CylinderGeometry(7, 7, 8, 16), p.axis), p.mat); hub.position[ax] = dir * L;
        // рукоятка поперёк штока (вертикально); поворот на 90° вокруг штока — «открыт»
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 40, 12), material(p.mat));
        const spin = new THREE.Group(); spin.position[ax] = dir * (L + 2); spin.add(bar);
        out.spin = spin; out.spinAxis = ax; break;
      }
    }
    return out;
  }
  // окно в корпусе: снят участок z > 0,5 и |x| < a (плоскости работают вместе — clipIntersection)
  // windowTop — окно только ниже этой высоты: над окном остаётся полоса корпуса (табличка, стрелка)
  const windowPlanes = (a, yt) => [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.5), new THREE.Plane(new THREE.Vector3(1, 0, 0), -a), new THREE.Plane(new THREE.Vector3(-1, 0, 0), -a)]
    .concat(yt !== null && yt !== undefined ? [new THREE.Plane(new THREE.Vector3(0, 1, 0), -yt)] : []);

  function build(tpl, values, opts) {
    clear();
    curTpl = tpl; curValues = values || {}; docNames = (opts && opts.names) || {};
    const sc = scopeOf(tpl, curValues);
    paintHex = tpl.paint && curValues[tpl.paint] !== undefined && PAINTS[Math.round(Number(curValues[tpl.paint]))] ? PAINTS[Math.round(Number(curValues[tpl.paint]))][0] : null;
    lcdMax = sc.dl ? Math.max(1, Math.min(4, Math.round(sc.dl))) : 4;
    const named = new Map();
    for (const p of tpl.parts) if (p.name) named.set(p.group || p.id, p);
    // kvars шаблона — переменные, зависящие от номера повтора k (высота луча, полухорда): пересчитываются на каждом k
    const setK = k => { sc.k = k; for (const [n, e] of Object.entries(tpl.kvars || {})) sc[n] = ev(e, sc); };
    setK(0);
    for (const p of tpl.parts || []) {
      const reps = p.repeat !== undefined ? Math.max(0, Math.min(64, Math.round(ev(p.repeat, sc)))) : 1;
      for (let k = 0; k < reps; k++) { setK(k); buildPart(p, sc, named, reps > 1 ? '_' + k : ''); }
      setK(0);
    }
    if (tpl.assembly && opts && opts.lib) buildAssembly(tpl, sc, opts.lib);
    if (!byPick.has(isolated)) isolated = null;
    if (!byPick.has(selected)) selected = null;
    autoExplode(tpl, sc);
    updateSlice();
    makeLabels();
    lastSc = sc; prin = prinRaw ? evalPrin(prinRaw) : null; makePins();
    if (scheme) { schemeConfig(); schemeApply(); }
    applyLook(); drawLcd(lcdText || '');
    if (scheme) { schemeCenter(); updateSlice(); }
    // сборка заметно поменялась (другое исполнение, отдельный конвертор) — камера отъезжает, чтобы всё влезло
    const rad = boxFor(explodeTo).getBoundingSphere(new THREE.Sphere()).radius;
    if (!home) { resize(); frame(0); }
    else if (isolated || lastRad && Math.abs(rad - lastRad) / lastRad > 0.06) frame(explodeTo, true, false);
    lastRad = rad;
    placeShadow();
  }
  let lastRad = 0, lookSet = null;
  // тень: по рамке сборки в собранном и разнесённом виде
  function placeShadow() {
    const b0 = boxFor(0), b1 = boxFor(1);
    if (b0.isEmpty()) { shadow.m.visible = false; return; }
    const c = b0.getCenter(new THREE.Vector3()), sz = b0.getSize(new THREE.Vector3()), R = Math.max(sz.x, sz.z, sz.y * 0.35);
    shadow.m.scale.set(Math.max(sz.x * 1.25, R * 0.6), 1, Math.max(sz.z * 1.6, R * 0.45));
    shadow.m.position.set(c.x, b0.min.y - 0.6, c.z);
    shadow.y0 = b0.min.y - 0.6; shadow.y1 = Math.min(b0.min.y, b1.isEmpty() ? b0.min.y : b1.min.y) - 0.6;
  }
  /* ---------- сборка из деталей (detali.js): экземпляр → части; часть = запись parts, как у деталей старого формата ---------- */
  function buildAssembly(tpl, sc, lib) {
    const insts = resolve(tpl, sc, lib);
    assembly = insts;
    // настройка потока — от первичного элемента (подвижная часть flow-element), иначе прямая труба
    let flowCfg = { mode: 0 };
    for (const inst of insts) for (const mv of inst.spec.moves || []) if (mv.kind === 'flow-element' && mv.flow) {
      flowCfg = Object.fromEntries(Object.entries(mv.flow).map(([k, e]) => [k, ev(e, inst.P)]));
    }
    const P0 = new THREE.Vector3(), Q0 = new THREE.Quaternion(), S0 = new THREE.Vector3();
    for (const inst of insts) {
      const geos = geometryOf(inst);
      inst.M.decompose(P0, Q0, S0);
      for (const part of inst.spec.parts || []) {
        const list = geos[part.id]; if (!list || !list.length) continue;
        const pick = pickOf(inst.def, part.id), meta = Object.assign({}, part, (tpl.meta || {})[pick] || {});
        const g = new THREE.Group(); g.position.copy(P0); g.quaternion.copy(Q0);
        const ms = list.map(({ geo, mat, text, dial }) => {
          const m = new THREE.Mesh(geo, material(mat));
          if (text !== undefined) {
            geo.computeBoundingBox(); const s = geo.boundingBox.getSize(new THREE.Vector3());
            m.material.map = tagTexture(text, s.x, s.y); m.material.needsUpdate = true;
          }
          if (dial) { m.material.map = dialTexture(dial); m.material.needsUpdate = true; }   // шкала показывающего прибора (манометр)
          if (geo.userData.double) m.userData.double = true;
          return m;
        });
        const mv = (inst.spec.moves || []).find(x => x.part === part.id);
        const sim = mv ? ((inst.def.sim || {})[mv.id] ?? mv.sim) : undefined;
        let spin = null, spinAxis = null, mvg = null;
        if (mv && mv.kind === 'rotate' && mv.pivot) {   // рукоятка: вращение вокруг своей оси через pivot
          const pv = new THREE.Vector3(ev(mv.pivot[0], inst.P), ev(mv.pivot[1], inst.P), ev(mv.pivot[2], inst.P));
          spin = new THREE.Group(); spin.position.copy(pv); spinAxis = mv.axis || 'z';
          ms.forEach(m => { m.geometry.translate(-pv.x, -pv.y, -pv.z); spin.add(m); }); g.add(spin);
        } else if (mv && WRAP_KINDS.has(mv.kind)) mvg = wrapMove(mv, inst, ms, g);
        else ms.forEach(m => g.add(m));
        // окно в корпусе (window/windowTop части — выражения от параметров детали; плоскости окна — в осях мира, как у старого формата)
        const win = part.window !== undefined ? ev(part.window, inst.P) : 0, winTop = part.windowTop !== undefined ? ev(part.windowTop, inst.P) : null;
        ms.forEach(m => { m.userData.pick = pick; m.userData.shell = !!part.shell; m.userData.win = win; m.userData.winTop = winTop; m.userData.cutaway = !!part.cutaway; });
        root.add(g);
        const ex = inst.explode.clone();
        if (part.explode) ex.add(new THREE.Vector3(ev(part.explode[0], inst.P), ev(part.explode[1], inst.P), ev(part.explode[2], inst.P)).applyQuaternion(Q0));
        const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3()).sub(g.position);
        // k — номер повтора экземпляра (путь УЗ расходомера): неисправность «pp#1», импульсы txA/txB по лучу k
        const kk = inst.def.k !== undefined ? Math.round(ev(inst.def.k, sc)) : 0;
        const rec = { id: inst.id + '.' + part.id, pick, k: kk, group: g, home: P0.clone(), ex, explicit: true, sim, shell: !!part.shell, cutaway: !!part.cutaway, win, winTop, meshes: ms, center: c, spin, spinAxis, inst: inst.id, part: part.id, mvg };
        if (mv && mv.kind === 'bulge') rec.bulge = { amp: ev(mv.amp, inst.P), rin: ev(mv.rin, inst.P) };
        if (mv && mv.kind === 'stream' && mv.path) makeStream(rec, mv, inst);
        parts.push(rec);
        if (!byPick.has(pick)) {
          const dn = docNames[pick];
          byPick.set(pick, { id: pick, name: dn ? dn.name : (meta.name || pick), info: (dn ? `По документу: «${dn.name}», ${dn.src}. ` : '') + (meta.info || ''), search: meta.search || '', label: !!meta.label, doc: dn || null, items: [], detail: inst.detail });
        } else if (meta.label && !byPick.get(pick).label) byPick.get(pick).label = true;
        byPick.get(pick).items.push(rec);
        if (sim === 'flow') {
          const cfg = Object.assign({}, flowCfg, inst.def.flow ? Object.fromEntries(Object.entries(inst.def.flow).map(([k, e]) => [k, ev(e, sc)])) : {});
          makeFlow(g, ev(mv.r, inst.P), ev(mv.len, inst.P), cfg, sc);
        }
        if (sim === 'plugH' || sim === 'plugL') g.visible = false;
        if (sim === 'glow' && !heatRec) heatRec = rec;
        if (sim === 'vprobe') probeRec = rec;   // сенсор вихрей: вспышка на каждый вихрь (как у старого формата)
        // ИК-луч: путь — в подвижной части детали (оси детали → мир)
        if (sim === 'ray' && mv.path) rays.push({ rec, pts: mv.path.map(a => vec(a, inst.P).applyMatrix4(inst.M)), t: 0 });
        // облако газа экземпляра (координаты шаблона, как cloud у деталей старого формата) — у первой части экземпляра
        if (inst.def.cloud && !gas) makeGas(inst.def.cloud, sc, rec);
        if (sim === 'txA' || sim === 'txB') txs[sim][kk] = rec;
      }
    }
  }
  /* подвижные части деталей (kind slide / turn / squash): части кладутся во вложенную группу, её двигает simFrame по MV[sim].
   * slide — сдвиг по оси axis на len × значение; turn — поворот вокруг оси axis ('x'|'y'|'z') через pivot от a0 до a1 градусов;
   * squash — пружина: длина вдоль axis от закреплённого конца pivot, L0 при 0, L0 + dL при 1. */
  const WRAP_KINDS = new Set(['slide', 'turn', 'squash']);
  function wrapMove(mv, inst, ms, g) {
    const P = inst.P, e = x => ev(x, P), w = new THREE.Group();
    const m = { kind: mv.kind, sim: (inst.def.sim || {})[mv.id] ?? mv.sim, g: w, v: null };
    if (mv.kind === 'slide') { m.axis = new THREE.Vector3(...mv.axis.map(e)).normalize(); m.len = e(mv.len); ms.forEach(x => w.add(x)); }
    else {
      const pv = new THREE.Vector3(...mv.pivot.map(e)); w.position.copy(pv); m.ax = mv.axis || 'z';
      ms.forEach(x => { x.geometry.translate(-pv.x, -pv.y, -pv.z); w.add(x); });
      if (mv.kind === 'turn') { m.a0 = e(mv.a0 ?? 0) * Math.PI / 180; m.a1 = e(mv.a1 ?? 0) * Math.PI / 180; }
      else { m.L0 = Math.max(1e-3, e(mv.L0)); m.dL = e(mv.dL); }
    }
    g.add(w); return m;
  }
  // поток по пути в осях детали: частицы бегут по кривой со скоростью по MV[sim] (0 — стоят и скрыты)
  function makeStream(rec, mv, inst) {
    const paths = (Array.isArray(mv.path[0][0]) ? mv.path : [mv.path]).map(pp => new THREE.CatmullRomCurve3(pp.map(a => vec(a, inst.P)), false, 'centripetal', 0.3));
    const n = 70, rr = ev(mv.r ?? 4, inst.P), geo = new THREE.SphereGeometry(Math.max(1, ev(mv.dot ?? 1.6, inst.P)), 7, 5);
    const mat = new THREE.MeshStandardMaterial({ color: PAL.medium, emissive: 0x0c3550, roughness: 0.4 });
    mat.userData.base = { transparent: false, opacity: 1, emissive: mat.emissive.clone(), emissiveIntensity: 1 };
    const m = new THREE.InstancedMesh(geo, mat, n); m.userData.noPick = true; m.frustumCulled = false; m.visible = false;
    const list = []; for (let i = 0; i < n; i++) list.push({ c: i % paths.length, t: Math.random(), j: 0.8 + 0.4 * Math.random(), o: new THREE.Vector3((Math.random() - 0.5) * rr, (Math.random() - 0.5) * rr, -Math.random() * rr) });
    rec.group.add(m);
    rec.stream = { m, paths, list, sim: (inst.def.sim || {})[mv.id] ?? mv.sim };
  }
  function moveFrame(r, dt) {
    const v = MV[r.mvg ? r.mvg.sim : r.sim];
    if (r.mvg) {
      const m = r.mvg, x = Number.isFinite(v) ? v : 0;
      if (m.kind === 'slide') m.g.position.copy(m.axis).multiplyScalar(m.len * x);
      else if (m.kind === 'turn') m.g.rotation[m.ax] = m.a0 + (m.a1 - m.a0) * x;
      else m.g.scale[m.ax] = Math.max(0.05, (m.L0 + m.dL * x) / m.L0);
    }
    if (r.bulge) {   // мембрана: середина (под тарелкой, r < rin) смещается на amp × значение, к заделке — плавно до нуля
      const g = (r.meshes.find(o => o.geometry.userData.base) || r.meshes[0]).geometry, base = g.userData.base; if (!base) return;
      const pos = g.attributes.position, R = g.userData.r, c0 = g.userData.c || [0, 0, 0], d = r.bulge.amp * (Number.isFinite(v) ? v : 0);
      const ax = g.userData.axis === 'y' ? 1 : g.userData.axis === 'z' ? 2 : 0, u = ax === 0 ? 1 : 0, w = ax === 2 ? 1 : 2;
      for (let i = 0; i < pos.count; i++) {
        const a = base[i * 3 + u] - c0[u], b = base[i * 3 + w] - c0[w], q = Math.hypot(a, b), k = q <= r.bulge.rin ? 1 : sm((R - q) / Math.max(1e-3, R - r.bulge.rin));
        pos.array[i * 3 + ax] = base[i * 3 + ax] + d * k;
      }
      pos.needsUpdate = true; g.computeVertexNormals();
    }
    if (r.stream) {
      const s = r.stream, sp = MV[s.sim] || 0, m4 = new THREE.Matrix4(), p = new THREE.Vector3();
      s.m.visible = sp > 0.002;
      if (!s.m.visible) return;
      s.list.forEach((q, i) => { q.t = (q.t + dt * (0.12 + 0.6 * sp) * q.j) % 1; p.copy(s.paths[q.c].getPointAt(q.t)).add(q.o); m4.makeTranslation(p.x, p.y, p.z); s.m.setMatrixAt(i, m4); });
      s.m.instanceMatrix.needsUpdate = true;
    }
  }
  function buildPart(p, sc, named, suffix) {
    if (p.when !== undefined && !ev(p.when, sc)) return;
    const pick = p.group || p.id;
    const meta = named.get(pick) || p;
    const base = vec(p.pos || [0, 0, 0], sc);
    const offs = (p.at || [[0, 0]]).map(o => { const a = ev(o[0], sc), b = ev(o[1], sc); return (p.atAxes === 'xy') ? new THREE.Vector3(a, b, 0) : (p.atAxes === 'yz') ? new THREE.Vector3(0, a, b) : new THREE.Vector3(a, 0, b); });
    const win = p.window !== undefined ? ev(p.window, sc) : 0, winTop = p.windowTop !== undefined ? ev(p.windowTop, sc) : null;
    offs.forEach((o, i) => {
      const g = new THREE.Group();
      const ms = meshesFor(p, sc);
      ms.forEach(m => { m.userData.pick = pick; m.userData.shell = !!p.shell; m.userData.win = win; m.userData.winTop = winTop; g.add(m); });
      if (ms.spin) { ms.spin.children.forEach(m => { m.userData.pick = pick; ms.push(m); }); g.add(ms.spin); }
      const hp = base.clone().add(o);
      if (p.kind === 'tube') hp.set(0, 0, 0);
      g.position.copy(hp);
      if (p.rot) g.rotation.set(...p.rot.map(x => ev(x, sc) * Math.PI / 180));
      const explicit = !!(p.explode || meta.explode);
      const ex = explicit ? vec(p.explode || meta.explode, sc) : new THREE.Vector3();
      if (p.radial) { const d = new THREE.Vector3(o.x, 0, o.z).normalize().multiplyScalar(p.radial); ex.add(d); }
      root.add(g);
      const box = new THREE.Box3().setFromObject(g); const c = box.getCenter(new THREE.Vector3()).sub(g.position);
      ms.forEach(m => { m.userData.cutaway = !!p.cutaway; });
      const rec = { id: p.id + suffix + (offs.length > 1 ? '_' + i : ''), pick, k: Math.round(sc.k || 0), group: g, home: hp, ex, explicit, sim: p.sim, shell: !!p.shell, cutaway: !!p.cutaway, win, winTop, meshes: ms, center: c, spin: ms.spin, spinAxis: ms.spinAxis };
      parts.push(rec);
      if (!byPick.has(pick)) {
        const dn = docNames[pick];
        byPick.set(pick, { id: pick, name: dn ? dn.name : (meta.name || pick), info: (dn ? `По документу: «${dn.name}», ${dn.src}. ` : '') + (meta.info || ''), search: meta.search || '', label: !!meta.label, doc: dn || null, items: [] });
      }
      byPick.get(pick).items.push(rec);
      if (p.sim === 'flow') makeFlow(g, ev(p.ri || p.r, sc), ev(p.flowLen || p.h, sc), p.flow || {}, sc);
      if (p.sim === 'beam' && p.kind === 'tube') beams[Math.round(ev(p.beam ?? 'k', sc))] = { rec, a: vec(p.path[0], sc), b: vec(p.path[p.path.length - 1], sc), t: Math.random(), dir: 1 };
      if (p.sim === 'ray' && p.kind === 'tube') rays.push({ rec, pts: p.path.map(a => vec(a, sc)), t: 0 });
      if (p.cloud) makeGas(p.cloud, sc, rec);
      if (p.sim === 'plugH' || p.sim === 'plugL') g.visible = false;
      if (p.sim === 'txA' || p.sim === 'txB') txs[p.sim][Math.round(sc.k)] = rec;
      if (p.sim === 'glow' && !heatRec) heatRec = rec;
      if (p.sim === 'vprobe') probeRec = rec;
    });
  }
  // разнесённый вид без смещений в шаблоне: деталь уходит от центра сборки к своему центру. Группа, у которой есть
  // деталь в центре (корпус с проушинами), стоит целиком; группа, разбросанная вокруг центра (два фланца, болты,
  // пары датчиков), расходится по деталям; остальные уходят группой.
  // Центр — начало координат шаблона (там основное тело: труба, корпус) или explodeCenter шаблона.
  function autoExplode(tpl, sc) {
    if (tpl.autoExplode === false || !parts.length) return;
    const all = new THREE.Box3(), cen = new Map(), gbox = new Map(), b = new THREE.Box3();
    for (const r of parts) {
      b.setFromObject(r.group); if (b.isEmpty()) continue;
      all.union(b); cen.set(r, b.getCenter(new THREE.Vector3()));
      if (!gbox.has(r.pick)) gbox.set(r.pick, new THREE.Box3()); gbox.get(r.pick).union(b);
    }
    if (all.isEmpty()) return;
    const C = tpl.explodeCenter ? vec(tpl.explodeCenter, sc) : new THREE.Vector3(), R = all.getBoundingSphere(new THREE.Sphere()).radius || 1;
    const push = d => { const len = d.length(); return len < R * 0.05 ? new THREE.Vector3() : d.normalize().multiplyScalar(R * 0.2 + len * 0.55); };
    for (const [pick, info] of byPick) {
      const items = info.items.filter(r => !r.explicit && cen.has(r)); if (!items.length) continue;
      const gc = gbox.get(pick).getCenter(new THREE.Vector3());
      const central = info.items.some(r => cen.has(r) && cen.get(r).distanceTo(C) < R * 0.08);
      if (central) items.forEach(r => r.ex.set(0, 0, 0));
      else if (gc.distanceTo(C) > R * 0.15 || items.length === 1) { const d = push(gc.clone().sub(C)); items.forEach(r => r.ex.copy(d)); }
      else items.forEach(r => r.ex.copy(push(cen.get(r).clone().sub(C))));
    }
  }
  function clear() {
    // В root есть и общие эффекты вне групп деталей. У InstancedMesh свои буферы.
    const resources = new Set();
    root.traverse(o => {
      if (o.isLineSegments) { resources.add(o.geometry); return; }   // контуры «Схемы»; их материалы общие
      if (!o.isMesh) return;
      for (const k of ['realMat', 'schemeMat']) if (o.userData[k]) resources.add(o.userData[k]);
      if (o.isInstancedMesh) resources.add(o);
      resources.add(o.geometry);
      resources.add(o.material);
      if (o.material.map && o.material.map !== lcdTex) resources.add(o.material.map);
    });
    resources.forEach(r => r.dispose());
    faultRecs.clear();
    root.clear(); parts = []; byPick = new Map(); flow = null; beams = []; rays = []; gas = null; vort = null;
    recirc = null; txs = { txA: [], txB: [] }; heatRec = null; probeRec = null; assembly = [];
    if (labels) labels.innerHTML = '';
  }
  // поток: частицы идут по линиям тока. mode (выражение шаблона): 0 — прямая труба (ультразвук), 1 — через отверстия
  // пластины (n отверстий радиуса rh на окружности rc: струи сжимаются к отверстиям и ускоряются), 2 — обтекание
  // осредняющей напорной трубки шириной bar, 3 — тело обтекания шириной bar: за ним вихревая дорожка Кармана.
  // Цвет — давление: тёплый (как газ в линии «+») до элемента, холодный («−») за ним; для mode 0 — цвет жидкости.
  function makeFlow(g, r, len, cfg, sc) {
    const n = 160, geo = new THREE.SphereGeometry(Math.max(1.2, r * 0.042), 7, 5);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x1a2a3a, roughness: 0.4 });
    mat.userData.base = { transparent: false, opacity: 1, emissive: mat.emissive.clone(), emissiveIntensity: 1 };
    const m = new THREE.InstancedMesh(geo, mat, n); m.userData.noPick = true; m.frustumCulled = false;
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const mode = cfg.mode !== undefined ? Math.round(ev(cfg.mode, sc)) : 1;
    const holes = [];
    if (mode === 1) {
      const hn = cfg.n !== undefined ? Math.round(ev(cfg.n, sc)) : 1, rc = cfg.rc !== undefined ? ev(cfg.rc, sc) : 0, rh = cfg.rh !== undefined ? ev(cfg.rh, sc) : r * (sc.beta || 0.6), rot = cfg.rot ? ev(cfg.rot, sc) : 0;
      // те же центры, что у пластины (plate): форма в плоскости (u, v) → после поворота y = v, z = −u
      for (let i = 0; i < hn; i++) { const a = rot + i * Math.PI * 2 / hn; holes.push({ y: rc * Math.sin(a), z: -rc * Math.cos(a), r: rh }); }
    }
    // тепловой: часть частиц идёт на высоте нагреваемого термометра — видно, как поток уносит теплоту
    const hy = cfg.hy !== undefined ? ev(cfg.hy, sc) : null;
    const seeds = []; for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * r * 0.86;
      let y = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (hy !== null && i % 3 === 0) { y = hy + (Math.random() - 0.5) * 10; z = (Math.random() - 0.5) * 22; }
      let h = 0, best = 1e9; holes.forEach((q, j) => { const d = (q.y - y) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; h = j; } });
      seeds.push({ x: (Math.random() - 0.5) * len, y, z, j: 0.85 + 0.3 * Math.random(), h, heat: 0 });
    }
    g.add(m);
    flow = { m, g, seeds, len, r, D: 2 * r, mode, holes, beta: sc.beta || (holes[0] ? holes[0].r / r : 0.6), bar: cfg.bar !== undefined ? ev(cfg.bar, sc) : r * 0.3, xb: cfg.x !== undefined ? ev(cfg.x, sc) : 0,
      cell: holes.length > 1 ? r * 0.55 : r * 0.86, hi: new THREE.Color(PAL.pHi), lo: new THREE.Color(PAL.pLo), liq: new THREE.Color(PAL.medium), hot: new THREE.Color(PAL.heat), t: 0 };
    if (mode === 3) makeVortex(g, r);
    if (mode === 1) makeRecirc(g, r, holes);
  }
  // зоны обратных токов за диафрагмой: частицы кружат у стенки между струёй и трубой, у стенки — против потока
  function makeRecirc(g, r, holes) {
    const n = 48, geo = new THREE.SphereGeometry(Math.max(1, r * 0.034), 6, 4);
    const mat = new THREE.MeshStandardMaterial({ color: 0xc9d4ff, emissive: 0x3a46a0, roughness: 0.5 });
    mat.userData.base = { transparent: false, opacity: 1, emissive: mat.emissive.clone(), emissiveIntensity: 1 };
    const m = new THREE.InstancedMesh(geo, mat, n); m.userData.noPick = true; m.userData.fx = true; m.frustumCulled = false; g.add(m);
    const rj = holes.length === 1 ? holes[0].r * 0.8 : r * 0.5;          // край струи в сжатом сечении
    const list = []; for (let i = 0; i < n; i++) list.push({ a: Math.random() * Math.PI * 2, ph: Math.random() * Math.PI * 2, k: 0.6 + 0.4 * Math.random() });
    recirc = { m, list, rc: (rj + r) / 2, ar: (r - rj) / 2 * 0.75, xc: 0.75 * 2 * r, ax: 0.62 * 2 * r };
  }
  const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  // где частица (с исходным местом s) в точке x: y, z, ускорение, давление 0…1
  function flowAt(s, x) {
    const f = flow, D = f.D;
    if (f.mode === 1) {
      // струя сжимается к отверстию, самая узкая — в сжатом сечении (VENA_D·D за диафрагмой, площадь ~0,64 отверстия),
      // дальше расширяется к стенке; давление — тот же профиль, что на графике (sim/raschet.js dpProfile)
      const q = f.holes[s.h] || { y: 0, z: 0, r: f.r * 0.6 }, k = Math.min(1, q.r * 0.85 / f.cell), kv = k * 0.8, xv = VENA_D * D;
      let kk;
      if (x < 0) { const w = Math.exp(-((x / (0.5 * D)) ** 2)); kk = 1 - w + w * k; }
      else if (x < xv) kk = k + (kv - k) * sm(x / xv);
      else kk = kv + (1 - kv) * sm((x - xv) / (2.6 * D));
      const y = q.y + (s.y - q.y) * kk, z = q.z + (s.z - q.z) * kk;
      return { y, z, v: 1 / Math.max(0.18, kk * kk), p: dpProfile(x / D, f.beta) };
    }
    if (f.mode === 2) {   // осредняющая трубка: обтекание, за ней след; потери почти восстанавливаются
      const b = Math.exp(-((x / (1.1 * f.bar)) ** 2)), half = f.bar * 0.6 + 3;
      const z = Math.abs(s.z) < half ? s.z + Math.sign(s.z || 1) * (half - Math.abs(s.z)) * b : s.z;
      const p = x < 0 ? 1 - 0.05 * b : Math.abs(s.z) < half ? 0.25 + 0.6 * sm(x / (1.6 * D)) : 0.7 + 0.15 * sm(x / D);
      return { y: s.y, z, v: 1 + 0.25 * b, p };
    }
    if (f.mode === 3) {   // за телом обтекания — качание струй с частотой срыва вихрей
      const behind = x > f.xb + f.bar * 0.5 ? sm((x - f.xb - f.bar * 0.5) / (0.4 * D)) : 0;
      const b = Math.exp(-(((x - f.xb) / (0.9 * f.bar)) ** 2)), half = f.bar * 0.55 + 2;
      let z = Math.abs(s.z) < half ? s.z + Math.sign(s.z || 1) * (half - Math.abs(s.z)) * b : s.z;
      z += behind * f.bar * 0.35 * Math.sin(2 * Math.PI * (S.vortexF * f.t) - (x - f.xb) / (f.bar * 0.7));
      return { y: s.y, z, v: 1 + 0.2 * b, p: -1 };
    }
    if (f.mode === 4) {   // погружной зонд (тепловой расходомер): обтекание стержня шириной bar в верхней половине трубы
      const b = Math.exp(-((x / (1.0 * f.bar)) ** 2)), half = f.bar * 0.6 + 2;
      const z = s.y > -f.r * 0.2 && Math.abs(s.z) < half ? s.z + Math.sign(s.z || 1) * (half - Math.abs(s.z)) * b : s.z;
      return { y: s.y, z, v: 1 + 0.15 * b, p: -1 };
    }
    return { y: s.y, z: s.z, v: 1, p: -1 };
  }
  // вихревая дорожка: вихри срываются поочерёдно с двух краёв тела обтекания и уходят по потоку.
  // Вихрь — вертикальный жгут вдоль тела обтекания: три кольца из 8 точек по высоте трубы.
  function makeVortex(g, r) {
    const n = 14 * 8 * 3, geo = new THREE.SphereGeometry(Math.max(1, r * 0.03), 6, 5);
    const mat = new THREE.MeshStandardMaterial({ color: 0xb9f2ff, emissive: 0x2a7f99, roughness: 0.4, transparent: true, opacity: 0.9 });
    mat.userData.base = { transparent: true, opacity: 0.9, emissive: mat.emissive.clone(), emissiveIntensity: 1 };
    const m = new THREE.InstancedMesh(geo, mat, n); m.userData.noPick = true; m.frustumCulled = false; g.add(m);
    vort = { m, list: [], phase: 0, side: 1, r };
  }
  // частицы (поток, вихри, газ) не отсекаются по рамке: она считается один раз, а в первом кадре скрытые частицы стоят за кадром
  // газ: частицы снаружи под насадкой и внутри камеры сенсора; число видимых — по концентрации; в разнесённом виде идут за деталью
  function makeGas(c, sc, owner) {
    const n = 120, geo = new THREE.SphereGeometry(1.6, 6, 5);
    const mat = new THREE.MeshStandardMaterial({ color: PAL.gas, emissive: 0x2f4a08, roughness: 0.5 });
    mat.userData.base = { transparent: false, opacity: 1, emissive: mat.emissive.clone(), emissiveIntensity: 1 };
    const m = new THREE.InstancedMesh(geo, mat, n); m.userData.noPick = true; m.frustumCulled = false; root.add(m);
    const box = { r: ev(c.r, sc), out: [ev(c.yOut0, sc), ev(c.yOut1, sc)], in: [ev(c.yIn0, sc), ev(c.yIn1, sc)], rIn: ev(c.rIn || c.r, sc), x: ev(c.x || 0, sc), z: ev(c.z || 0, sc) };
    const pts = []; for (let i = 0; i < n; i++) pts.push({ inside: i % 2 === 1, p: new THREE.Vector3(), v: new THREE.Vector3(), rank: Math.floor(i / 2) });
    pts.forEach(q => respawn(q, box));
    gas = { m, pts, box, n, owner };
  }
  function respawn(q, b) {
    const [y0, y1] = q.inside ? b.in : b.out, rr = (q.inside ? b.rIn : b.r) * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
    q.p.set(b.x + Math.cos(a) * rr, y0 + Math.random() * (y1 - y0), b.z + Math.sin(a) * rr);
  }
  const shiftOf = rec => rec ? rec.group.position.clone().sub(rec.home) : V0.clone();
  /* ---------- подписи ---------- */
  function makeLabels() {
    if (!labels) return;
    labels.innerHTML = '';
    // scheme.labels шаблона — подписи «Схемы»: могут быть и у деталей без подписи в объёмном виде
    const sl = new Set((curTpl && curTpl.scheme && curTpl.scheme.labels) || []);
    for (const p of byPick.values()) {
      p.schemeLabel = sl.has(p.id);
      if (!p.label && !p.schemeLabel) continue;
      const d = document.createElement('button'); d.type = 'button'; d.className = 'lbl3d' + (p.doc ? ' doc' : ''); d.textContent = p.name; d.dataset.pick = p.id;
      d.addEventListener('click', e => { e.stopPropagation(); select(p.id); api.onPick && api.onPick(p.id); });
      labels.appendChild(d); p.el = d;
    }
  }
  const tmp = new THREE.Vector3();
  // подписи и метки не заходят под ряд кнопок вида и подпись шага (сверху) и под ток и график (снизу): прямоугольники
  // панелей сцены, пересчёт раз в полсекунды
  let keep = null, keepT = -1;
  function keepOut() {
    const now = performance.now();
    if (keep && now - keepT < 500) return keep;
    keepT = now; keep = { top: 0, boxes: [] };
    const st = canvas.parentElement; if (!st) return keep;
    const sr = st.getBoundingClientRect();
    for (const sel of ['.vtools', '.prin-cap', '#slice']) { const e = st.querySelector(sel); if (e && !e.hidden && e.offsetHeight) keep.top = Math.max(keep.top, e.getBoundingClientRect().bottom - sr.top + 2); }
    for (const sel of ['.readout', '.chart3d', '.prin-btn', '#liveControl']) { const e = st.querySelector(sel); if (e && !e.hidden && e.offsetHeight) { const r = e.getBoundingClientRect(); keep.boxes.push({ l: r.left - sr.left, r: r.right - sr.left, t: r.top - sr.top - 2 }); } }
    return keep;
  }
  // сдвинуть прямоугольник подписи в свободную полосу по вертикали; не влезает — null
  function clampRect(rect, h) {
    const k = keepOut(), lh = rect.b - rect.t;
    let lo = h; for (const b of k.boxes) if (rect.l < b.r && rect.r > b.l) lo = Math.min(lo, b.t);
    let dy = 0;
    if (rect.t < k.top) dy = k.top - rect.t; else if (rect.b > lo) dy = lo - rect.b;
    if (rect.t + dy < k.top - 0.5 || rect.b + dy > lo + 0.5 || lo - k.top < lh) return null;
    rect.t += dy; rect.b += dy; return dy;
  }
  function placeLabels() {
    const w = canvas.clientWidth, h = canvas.clientHeight, placed = [];
    placePins(w, h, placed);
    if (!labels) return;
    labels.hidden = !showLabels;
    if (!showLabels) return;
    if (scheme) { placeLabelsScheme(w, h, placed); return; }
    if (leadSvg) leadSvg.style.display = 'none';
    for (const p of byPick.values()) if (p.el && !p.label) { p.el.hidden = true; if (p.lead) p.lead.style.display = 'none'; }   // только для «Схемы»
    const order = [...byPick.values()].filter(p => p.el && p.label).sort((a, b) => (b.id === selected) - (a.id === selected));
    for (const p of order) {
      if (isolated) { p.el.hidden = true; continue; }
      const r = p.items[0];
      tmp.copy(r.center).add(r.group.position);
      if ((cut || prin?.cut || r.cutaway) && cutPlane.distanceToPoint(tmp) < -40 && r.shell) { p.el.hidden = true; continue; }
      if (prin && roleOf(p.id) !== 'focus' && selected !== p.id) { p.el.hidden = true; continue; }
      tmp.project(cam);
      const off = tmp.z > 1 || Math.abs(tmp.x) > 1.05 || Math.abs(tmp.y) > 1.05;
      p.el.classList.toggle('on', selected === p.id);
      if (off) { p.el.hidden = true; continue; }
      const lw = p.el.offsetWidth || 90, lh = p.el.offsetHeight || 26;
      const x = THREE.MathUtils.clamp((tmp.x + 1) / 2 * w, lw / 2 + 4, w - lw / 2 - 4);
      let y = (1 - tmp.y) / 2 * h;
      const rect = { l: x - lw / 2, r: x + lw / 2, t: y - lh / 2, b: y + lh / 2, sel: selected === p.id };
      const dy = clampRect(rect, h); if (dy === null) { p.el.hidden = true; continue; }
      y += dy;
      // подписи не наезжают друг на друга: при наложении остаётся выбранная или та, что выше в списке шаблона
      const clash = placed.find(q => rect.l < q.r + 4 && rect.r > q.l - 4 && rect.t < q.b + 2 && rect.b > q.t - 2);
      if (clash && !rect.sel) { p.el.hidden = true; continue; }
      p.el.hidden = false; placed.push(rect);
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  /* ---------- принцип работы: метки и график ---------- */
  // шаг: { focus: [детали], ctx: [детали-обстановка], hl: [главные детали — мягко пульсируют], cut, dir: [x, y, z], zoom,
  //        fit: [[x, y, z], [x, y, z]] — рамка кадра, marks: [{ at: [x, y, z], t, c }], chart: { taps: [x+, x−] } }
  function evalPrin(st) {
    const sc = lastSc || {}, safe = (f, d) => { try { return f(); } catch (e) { return d; } };
    return {
      focus: new Set(st.focus || []), ctx: new Set(st.ctx || []), hl: new Set(st.hl || []), cut: !!st.cut,
      dir: st.dir ? new THREE.Vector3(...st.dir).normalize() : null, zoom: st.zoom || 1,
      marks: (st.marks || []).map(m => ({ v: safe(() => vec(m.at, sc), null), t: m.t, c: m.c || '', a: m.a || 'c' })).filter(m => m.v),
      fit: st.fit ? safe(() => new THREE.Box3(vec(st.fit[0], sc), vec(st.fit[1], sc)), null) : null,
      chart: st.chart ? { taps: (st.chart.taps || []).map(x => safe(() => ev(x, sc), 0)) } : null
    };
  }
  const stageEl = canvas.parentElement;
  function makePins() {
    if (!stageEl) return;
    if (!pinsEl) {
      pinsEl = document.createElement('div'); pinsEl.className = 'pins3d';
      pinsEl.style.cssText = 'position:absolute;inset:0;z-index:1;pointer-events:none';
      stageEl.insertBefore(pinsEl, labels ? labels.nextSibling : null);
    }
    pinsEl.innerHTML = '';
    if (!prin) return;
    const colors = { hi: css(PAL.pHi), lo: css(PAL.pLo), sense: css(PAL.sense), gas: css(PAL.gas), heat: css(PAL.heat), us: css(PAL.ultrasound), sig: css(PAL.signal), medium: css(PAL.medium) };
    for (const m of prin.marks) {
      const d = document.createElement('span'); d.textContent = m.t;
      const c = colors[m.c] || 'var(--acc2, #8fd0ff)';
      d.style.cssText = `position:absolute;left:0;top:0;white-space:nowrap;padding:2px 7px 2px 6px;border-radius:7px;font:700 11.5px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink,#eef3f9);background:var(--glass,rgba(10,18,30,.72));border:1px solid ${c};border-left:4px solid ${c};box-shadow:0 1px 6px rgba(0,0,0,.25)`;
      pinsEl.appendChild(d); m.el = d;
    }
  }
  function placePins(w, h, placed) {
    if (!prin || !pinsEl) return;
    for (const m of prin.marks) {
      tmp.copy(m.v).project(cam);
      if (tmp.z > 1 || Math.abs(tmp.x) > 1.02 || Math.abs(tmp.y) > 1.02) { m.el.hidden = true; continue; }
      // a: «l» — метка начинается у точки (вправо), «r» — кончается у точки, иначе по центру
      const x = (tmp.x + 1) / 2 * w, lw = m.el.offsetWidth || 70, lh = 22;
      const sx = THREE.MathUtils.clamp(m.a === 'l' ? 0 : m.a === 'r' ? -lw : -lw / 2, 4 - x, w - lw - 4 - x);
      let y = (1 - tmp.y) / 2 * h;
      const rect = { l: x + sx, r: x + sx + lw, t: y - lh / 2, b: y + lh / 2 };
      const dy = clampRect(rect, h); if (dy === null) { m.el.hidden = true; continue; }
      y += dy;
      if (placed.find(q => rect.l < q.r + 3 && rect.r > q.l - 3 && rect.t < q.b + 1 && rect.b > q.t - 1)) { m.el.hidden = true; continue; }
      m.el.hidden = false; placed.push(rect);
      m.el.style.transform = `translate(${(x + sx).toFixed(1)}px, ${y.toFixed(1)}px) translate(0, -50%)`;
    }
  }
  // график «давление вдоль трубы» (сужающее устройство): от −2·D до 7·D, отборы «+» и «−», перепад ΔP и безвозвратная потеря.
  // Высота провала — по текущему перепаду (ΔP ~ Q²): поток вдвое быстрее — провал вчетверо глубже
  function drawChart() {
    const want = !!(prin && prin.chart && flow && flow.mode === 1 && stageEl);
    if (!want) { if (chartEl) chartEl.hidden = true; return; }
    if (!chartEl) {
      chartEl = document.createElement('canvas'); chartEl.className = 'chart3d'; chartEl.setAttribute('aria-label', 'График давления вдоль трубы');
      chartEl.style.cssText = 'position:absolute;inset:auto 8px 8px auto;z-index:2;width:176px;height:104px;border-radius:12px;border:1px solid var(--line,rgba(140,170,210,.25));background:var(--glass,rgba(10,18,30,.72));pointer-events:none';
      stageEl.appendChild(chartEl);
    }
    chartEl.hidden = false;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = 176, H = 104;
    if (chartEl.width !== Math.floor(W * dpr)) { chartEl.width = W * dpr; chartEl.height = H * dpr; }
    const g = chartEl.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const ink = getComputedStyle(chartEl).color || '#cfe0f5';
    const x0 = 10, x1 = W - 8, yTop = 30, yBot = H - 16, xs = xD => x0 + (xD + 2) / 9 * (x1 - x0);
    const f = Math.min(1.25, flowSpeed * flowSpeed), hs = (yBot - yTop) / 1.25, beta = flow.beta;
    const P = xD => yTop + f * hs * (1 - dpProfile(xD, beta));
    g.font = '700 10.5px system-ui, sans-serif'; g.fillStyle = ink; g.globalAlpha = 0.9; g.fillText('Давление вдоль трубы', 8, 13);
    g.globalAlpha = 1;
    // диафрагма
    g.strokeStyle = css(PAL.metal); g.lineWidth = 2; g.beginPath(); g.moveTo(xs(0), 18); g.lineTo(xs(0), yBot + 4); g.stroke();
    // кривая с цветом давления: оранжевый — выше, синий — ниже
    const grd = g.createLinearGradient(0, yTop, 0, yTop + hs); grd.addColorStop(0, css(PAL.pHi)); grd.addColorStop(1, css(PAL.pLo));
    g.strokeStyle = grd; g.lineWidth = 2.4; g.beginPath();
    for (let i = 0; i <= 90; i++) { const xD = -2 + i / 10, y = P(xD); i ? g.lineTo(xs(xD), y) : g.moveTo(xs(xD), y); }
    g.stroke();
    // отборы и перепад, который видит датчик
    const D = flow.D || 1, [tH, tL] = prin.chart.taps.length === 2 ? prin.chart.taps.map(x => x / D) : [-0.06, 0.06];
    const yH = P(tH), yL = P(tL), xB = xs(Math.max(tL, 0)) + 5;
    g.strokeStyle = ink; g.globalAlpha = 0.85; g.lineWidth = 1; g.beginPath(); g.moveTo(xB, yH); g.lineTo(xB, yL); g.moveTo(xB - 3, yH); g.lineTo(xB + 3, yH); g.moveTo(xB - 3, yL); g.lineTo(xB + 3, yL); g.stroke();
    g.globalAlpha = 1; g.font = '700 10px system-ui, sans-serif';
    g.fillStyle = css(PAL.pHi); g.fillText('+', xs(tH) - 10, yTop - 3);
    g.fillStyle = css(PAL.pLo); g.fillText('−', xs(Math.max(tL, 0)) + 3, yTop - 3);
    g.fillStyle = ink; if (yL - yH > 9) g.fillText('ΔP', xB + 4, (yH + yL) / 2 + 3);
    // сжатое сечение и потеря
    const yV = P(VENA_D), yR = P(7);
    g.globalAlpha = 0.7; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(xs(VENA_D), yV); g.lineTo(xs(VENA_D), yBot + 4); g.stroke(); g.setLineDash([]);
    g.font = '600 9.5px system-ui, sans-serif'; g.fillText('сжатие', xs(VENA_D) + 2, yBot + 12);
    if (yR - yTop > 8) { g.beginPath(); g.moveTo(x1 - 3, yTop); g.lineTo(x1 - 3, yR); g.stroke(); g.fillText('потеря', x1 - 36, yR + 11); }
    g.globalAlpha = 0.55; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x0, yTop); g.lineTo(x1, yTop); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  }

  /* ---------- вид ---------- */
  // в режиме «принцип» деталь в фокусе — как есть, деталь-обстановка (ctx) — полупрозрачная, остальное — едва видно
  const roleOf = pick => !prin ? 'all' : prin.focus.has(pick) ? 'focus' : prin.ctx.has(pick) ? 'ctx' : 'ghost';
  let slice = 0;
  function updateSlice() {
    if (scheme) { schemePlane(); return; }
    cutPlane.normal.set(0, 0, -1);
    // Ноль — ось прибора. Смещение относительно размеров текущей сборки.
    if (!cut || !slice || prin) { cutPlane.constant = 0.5; return; }
    const box = boxFor(explodeTo);
    cutPlane.constant = Math.abs(slice) * (slice < 0 ? box.min.z : box.max.z);
  }
  function applyLook() {
    const cutNow = cut || !!(prin && prin.cut);
    for (const r of parts) {
      const role = roleOf(r.pick);
      r.group.visible = (!isolated || isolated === r.pick) &&
        (r.sim !== 'plugH' || plugs.H) && (r.sim !== 'plugL' || plugs.L) && !(scheme && scheme.hide.has(r.pick));
      // в «Схеме» режутся все детали, кроме scheme.show; окон в корпусах нет — сечение и так открывает всё
      const cutThis = scheme ? !scheme.show.has(r.pick) : cutNow || r.cutaway;
      const win = !scheme && !cutNow && !r.cutaway && r.win > 0 ? windowPlanes(r.win, r.winTop) : null;
      r.group.traverse(o => {
        if (o.isLineSegments) { o.material = schemeLineMat(o.userData.sec, cutThis && !o.userData.sec, o.parent && o.parent.material); return; }
        if (!o.isMesh) return;
        const m = o.material, b = m.userData.base;
        m.clippingPlanes = cutThis ? [cutPlane] : win;
        m.clipIntersection = !!win;
        m.side = scheme || cutThis || win || o.userData.double || o.geometry.type === 'RingGeometry' || o.geometry.type === 'LatheGeometry' ? THREE.DoubleSide : THREE.FrontSide;
        if (o.userData.noPick) { if (prin || scheme) m.clippingPlanes = null; m.needsUpdate = true; return; }   // частицы не гасятся; в «принципе» и «схеме» видны целиком
        const ghost = (xray && !isolated && r.shell) || role === 'ghost' || (role === 'ctx' && r.shell);
        const op = role === 'ghost' ? 0.06 : role === 'ctx' ? 0.2 : 0.14;
        m.transparent = ghost || b.transparent; m.opacity = ghost ? Math.min(op, b.opacity) : b.opacity; m.depthWrite = !ghost && !b.transparent;
        o.userData.ghost = role === 'ghost';
        m.needsUpdate = true;
      });
    }
  }
  function tint(t) {
    const pulse = 0.55 + 0.45 * Math.sin(t * 5);
    for (const r of parts) for (const o of r.meshes) {
      const m = o.material, b = m.userData.base;
      if (faultParts.has(r.pick) || faultRecs.has(r)) { m.emissive.setHex(PAL.fault); m.emissiveIntensity = 0.35 + 0.45 * pulse; }
      else if (!isolated && selected === r.pick) { m.emissive.setHex(PAL.select); m.emissiveIntensity = 0.3 + 0.35 * pulse; }
      else if (focusSet.has(r.pick)) { m.emissive.setHex(PAL.focus); m.emissiveIntensity = 0.5; }
      else if (prin && prin.hl.has(r.pick)) { m.emissive.setHex(PAL.focus); m.emissiveIntensity = 0.22 + 0.22 * pulse; }   // главная деталь шага
      else { m.emissive.copy(b.emissive); m.emissiveIntensity = b.emissiveIntensity; }
    }
  }
  // вписать рамку в кадр: по меньшему из углов обзора (экран телефона — узкий); anim — плавный переход
  let camAnim = null;
  function boxFor(t) {
    const box = new THREE.Box3(), b = new THREE.Box3();
    for (const r of parts) {
      if (!r.group.visible) continue;
      b.setFromObject(r.group); if (b.isEmpty()) continue;
      const want = r.home.clone().addScaledVector(r.ex, t);
      b.translate(want.sub(r.group.position)); box.union(b);
    }
    return box;
  }
  function boxOfPicks(set, t) {
    const box = new THREE.Box3(), b = new THREE.Box3();
    for (const r of parts) {
      if (!set.has(r.pick) || !r.group.visible) continue;
      b.setFromObject(r.group); if (b.isEmpty()) continue;
      b.translate(r.home.clone().addScaledVector(r.ex, t).sub(r.group.position)); box.union(b);
    }
    return box;
  }
  function frame(t = explodeTo, anim = false, keepDir = false) {
    if (scheme) { frameScheme(t, anim); return; }
    // рамка шага: своя (fit — участок трубы у диафрагмы) или по деталям в фокусе
    const pbox = prin ? (prin.fit ? prin.fit.clone() : boxOfPicks(prin.focus, t)) : null, usePrin = pbox && !pbox.isEmpty();
    const lbox = !usePrin && !isolated && lookSet ? boxOfPicks(lookSet, t) : null;
    const box = usePrin ? pbox : isolated ? boxOfPicks(new Set([isolated]), t) : lbox && !lbox.isEmpty() ? lbox : boxFor(t), s = box.getBoundingSphere(new THREE.Sphere());
    // сверху ряд кнопок вида (или подпись шага), снизу ток: кадр строится по видимой части между ними
    if (!insetManual) autoInset();
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, hv = Math.max(80, h - insetTop - insetBot), H2 = h + Math.abs(insetTop - insetBot);
    const tf = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), vf = 2 * Math.atan(tf * hv / H2), hf = 2 * Math.atan(tf * w / H2);
    const dir = usePrin && prin.dir && !keepDir ? prin.dir.clone()
      : keepDir ? camera.position.clone().sub(controls.target).normalize()
      : isolated === 'board' ? new THREE.Vector3(0.22, 0.14, 1).normalize()
      : isolated === 'terminals' ? new THREE.Vector3(-0.3, 0.2, -1).normalize()
      : new THREE.Vector3(0.75, 0.32, 1).normalize();
    let dist = 0;
    {   // вписать углы рамки, а не шар: длинная труба занимает всю ширину, высокий прибор не уходит под кнопки
      const f = dir.clone().negate(), up = Math.abs(f.y) > 0.98 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
      const rt = new THREE.Vector3().crossVectors(f, up).normalize(), u = new THREE.Vector3().crossVectors(rt, f), th = Math.tan(hf / 2), tv = Math.tan(vf / 2);
      for (let i = 0; i < 8; i++) {
        const d = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(s.center);
        dist = Math.max(dist, Math.abs(d.dot(rt)) / th - d.dot(f), Math.abs(d.dot(u)) / tv - d.dot(f));
      }
      dist = dist * (usePrin ? 1.08 / prin.zoom : 1.1);
    }
    const target = s.center.clone(), pos = target.clone().addScaledVector(dir, dist);
    controls.minDistance = Math.max(0.5, dist / 50);
    controls.maxDistance = dist * 5;
    camera.near = Math.max(0.01, dist / 2000); camera.far = dist * 12; camera.updateProjectionMatrix();
    if (anim) camAnim = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: target, k: 0 };
    else { camAnim = null; camera.position.copy(pos); controls.target.copy(target); controls.update(); }
    if (!keepDir && !usePrin && !isolated && !lookSet) home = { pos, target };
  }
  function camStep(dt) {
    if (scheme) { schemeCamStep(dt); return; }
    if (!camAnim) return;
    camAnim.k = Math.min(1, camAnim.k + dt * 2.2);
    const e = camAnim.k * camAnim.k * (3 - 2 * camAnim.k);
    camera.position.lerpVectors(camAnim.p0, camAnim.p1, e); controls.target.lerpVectors(camAnim.t0, camAnim.t1, e);
    if (camAnim.k >= 1) camAnim = null;
  }
  controls.addEventListener('start', () => { camAnim = null; });

  /* ---------- состояние модели: прогиб мембраны, индикатор, вентили, засоры, поток ---------- */
  // индикатор: первая строка крупно, остальные мельче; строк не больше, чем у дисплея прибора (параметр dl шаблона)
  function drawLcd(t) {
    if (!lcdCanvas) return;
    const c = lcdCanvas.getContext('2d'), ls = String(t).split('\n').slice(0, lcdMax), n = Math.max(1, ls.length);
    const L = [[[64, 86]], [[54, 74], [26, 122]], [[46, 52], [24, 92], [22, 132]], [[40, 42], [21, 76], [20, 106], [18, 136]]][n - 1];
    c.fillStyle = '#c7d8b6'; c.fillRect(0, 0, 256, 150);
    c.fillStyle = '#1b2a17'; c.textAlign = 'center';
    ls.forEach((s, i) => { c.font = `${i ? 600 : 700} ${L[i][0]}px ui-monospace, Menlo, monospace`; c.fillText(s || '', 128, L[i][1]); });
    lcdTex.needsUpdate = true;
  }
  function setSim(s) {
    if ('defl' in s) defl = s.defl;
    if ('eqOpen' in s) eqOpen = s.eqOpen;
    if ('plugH' in s) plugs.H = s.plugH;
    if ('plugL' in s) plugs.L = s.plugL;
    if ('flow' in s) flowSpeed = s.flow;
    if ('lcd' in s && s.lcd !== lcdText) { lcdText = s.lcd; drawLcd(s.lcd); }
    for (const k of ['beams', 'gasOut', 'gasIn', 'ir', 'heat', 'vortexF', 'clog', 'empty', 'dirty', 'lampOff', 'gauge']) if (k in s) S[k] = s[k];
    if (s.mv) Object.assign(MV, s.mv);
  }
  function simFrame(dt) {
    for (const r of parts) {
      if (r.mvg || r.bulge || r.stream) moveFrame(r, dt);
      if (r.sim === 'diaphragm') {
        const g = (r.meshes.find(m => m.geometry.userData.base) || r.meshes[0]).geometry, pos = g.attributes.position, base = g.userData.base, R = g.userData.r, c0 = g.userData.c || [0, 0, 0];
        if (!base) continue;
        // мембрана прогибается поперёк своей плоскости: в плоскости YZ — по X (к камере «−»), в плоскости XZ — по Y (вверх)
        const ax = g.userData.axis === 'y' ? 1 : g.userData.axis === 'z' ? 2 : 0, u = ax === 0 ? 1 : 0, v = ax === 2 ? 1 : 2;
        for (let i = 0; i < pos.count; i++) {
          const a = base[i * 3 + u] - c0[u], b = base[i * 3 + v] - c0[v], q = 1 - (a * a + b * b) / (R * R);
          pos.array[i * 3 + ax] = base[i * 3 + ax] + defl * Math.min(6, R * 0.3) * Math.max(0, q);
        }
        pos.needsUpdate = true; g.computeVertexNormals();
      }
      if (r.sim === 'eqHandle' && r.spin) {
        const want = eqOpen ? Math.PI / 2 : 0;
        r.spin.rotation[r.spinAxis] += (want - r.spin.rotation[r.spinAxis]) * Math.min(1, dt * 8);
      }
      if (r.sim === 'plugH') r.group.visible = plugs.H && (!isolated || isolated === r.pick);
      if (r.sim === 'plugL') r.group.visible = plugs.L && (!isolated || isolated === r.pick);
      // показывающий манометр: чувствительный элемент, тяга, сектор, трибка и стрелка — геометрия детали сама пересчитывает
      // точки по состоянию { f — доля шкалы у стрелки, e — деформация элемента } (deform в генераторе детали)
      if (GAUGE_SIMS.has(r.sim) && S.gauge) for (const m of r.meshes) if (m.geometry.userData.deform) m.geometry.userData.deform(S.gauge);
    }
    if (flow) {
      const m4 = new THREE.Matrix4(), c = new THREE.Color(), v = 30 + 170 * Math.abs(flowSpeed), sgn = flowSpeed < 0 ? -1 : 1;
      // где нагреваемый термометр в осях трубы (тепловой расходомер)
      let hp = null;
      if (heatRec && flow.mode === 4) { hp = heatRec.center.clone().add(heatRec.group.position).sub(flow.g.position); }
      flow.t += dt;
      flow.seeds.forEach((s, i) => {
        const a = flowAt(s, s.x);
        s.x += sgn * v * dt * s.j * (0.5 + 0.5 * a.v);   // в сужении быстрее (неразрывность)
        if (s.x > flow.len / 2) s.x -= flow.len; if (s.x < -flow.len / 2) s.x += flow.len;
        const n = flowAt(s, s.x);
        m4.makeTranslation(s.x, n.y, n.z); flow.m.setMatrixAt(i, m4);
        // тепловой: частица, прошедшая у нагреваемого термометра, уносит теплоту — краснеет и остывает по течению
        if (hp) {
          if (Math.abs(s.x - hp.x) < 10 && Math.abs(n.y - hp.y) < 10 && Math.abs(s.z - hp.z) < 9) s.heat = Math.max(s.heat, Math.min(1, 0.35 + S.heat));
          else s.heat *= Math.exp(-dt * 0.55);
        }
        if (n.p < 0) c.copy(flow.liq); else c.copy(flow.lo).lerp(flow.hi, n.p);
        if (s.heat > 0.02) c.lerp(flow.hot, Math.min(1, s.heat * 1.6));
        flow.m.setColorAt(i, c);
      });
      flow.m.instanceMatrix.needsUpdate = true; if (flow.m.instanceColor) flow.m.instanceColor.needsUpdate = true;
      flow.m.visible = Math.abs(flowSpeed) > 0.001 && !S.empty;
      if (recirc) {   // обратные токи: кружат тем быстрее, чем больше расход; у стенки идут против потока
        const R = recirc; R.m.visible = flow.m.visible;
        if (R.m.visible) {
          R.list.forEach((q, i) => {
            q.ph += dt * (0.8 + 3.2 * Math.abs(flowSpeed)) * q.k;
            const x = R.xc + R.ax * Math.cos(q.ph), rr = R.rc + R.ar * Math.sin(q.ph);
            m4.makeTranslation(x, Math.cos(q.a) * rr, Math.sin(q.a) * rr); R.m.setMatrixAt(i, m4);
          });
          R.m.instanceMatrix.needsUpdate = true;
        }
      }
      if (vort) {
        const f = flow, sp = v * 0.9;
        vort.m.visible = flow.m.visible && S.vortexF > 0.01;
        vort.phase += dt * S.vortexF;
        while (vort.phase >= 0.5) { vort.phase -= 0.5; vort.side = -vort.side; vflash = 1; vort.list.push({ x: f.xb + f.bar * 0.6, z: vort.side * f.bar * 0.45, a: 0, s: vort.side }); if (vort.list.length > 14) vort.list.shift(); }
        const m4v = new THREE.Matrix4(); let k = 0;
        vort.list = vort.list.filter(q => q.x < f.len / 2 - f.bar * 0.5);   // за фланцем вихрей не рисуем
        for (const q of vort.list) {
          q.x += sp * dt; q.a += dt * 6 * q.s; q.z += q.s * dt * f.bar * 0.08;
          const rr = Math.min(f.bar * 0.45, 2 + (q.x - f.xb) * 0.06);
          for (const yy of [-0.5, 0, 0.5]) for (let j = 0; j < 8; j++) {
            const an = q.a + j * Math.PI / 4; m4v.makeTranslation(q.x + Math.cos(an) * rr, yy * f.r, q.z + Math.sin(an) * rr); vort.m.setMatrixAt(k++, m4v);
          }
        }
        for (; k < vort.m.count; k++) { m4v.makeTranslation(0, 0, -1e5); vort.m.setMatrixAt(k, m4v); }
        vort.m.instanceMatrix.needsUpdate = true;
      }
    }
    // пьезозонд вихревого: на каждый вихрь — импульс (вспышка) и лёгкий наклон в сторону вихря
    if (probeRec) {
      vflash = Math.max(0, vflash - dt * 5);
      const on = vort && vort.m.visible, side = vort ? vort.side : 1;
      probeRec.group.rotation.x += ((on ? side * 0.035 : 0) - probeRec.group.rotation.x) * Math.min(1, dt * 14);
      if (!faultParts.has(probeRec.pick) && selected !== probeRec.pick) for (const o of probeRec.meshes) { o.material.emissive.setHex(PAL.sense); o.material.emissiveIntensity = on ? 0.1 + 1.1 * vflash : 0.05; }
    }
    // ультразвук: импульс бежит по лучу от датчика к датчику и обратно; по потоку — быстрее, против — медленнее
    for (let i = 0; i < beams.length; i++) {
      const bm = beams[i]; if (!bm) continue;
      const st = S.beams[i] || { on: true, k: 0 };
      if (!bm.dot) {
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x7fe3ff, emissiveIntensity: 1.4 });
        mat.userData.base = { transparent: false, opacity: 1, emissive: mat.emissive.clone(), emissiveIntensity: 1.4 };
        bm.dot = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 8), mat); bm.dot.userData.noPick = true; root.add(bm.dot);
      }
      if (!bm.trail) {   // хвост импульса: две точки поменьше позади — видно направление
        bm.trail = [0.7, 0.45].map(sz => { const m = new THREE.Mesh(bm.dot.geometry, bm.dot.material.clone()); m.scale.setScalar(sz); m.userData.noPick = true; root.add(m); return m; });
      }
      bm.dot.visible = !!st.on && !S.empty; bm.trail.forEach(m => { m.visible = bm.dot.visible; });
      const tx = txs[bm.dir > 0 ? 'txB' : 'txA'][i], tf = txs[bm.dir > 0 ? 'txA' : 'txB'][i];
      bm.fl = Math.max(0, (bm.fl || 0) - dt * 4);
      for (const rec of [tx, tf]) if (rec && !faultParts.has(rec.pick) && !faultRecs.has(rec) && selected !== rec.pick) for (const o of rec.meshes) { o.material.emissive.setHex(PAL.ultrasound); o.material.emissiveIntensity = rec === tf ? 0.15 + 0.9 * Math.max(0, 1 - bm.t * 4) : 0.15 + 0.9 * bm.fl; }
      if (!bm.dot.visible) continue;
      const along = bm.dir > 0 ? 1 + (st.k || 0) : 1 - (st.k || 0);    // k = v·cosφ / c, усилено для глаза
      bm.t += dt * 0.9 * along;
      if (bm.t >= 1) { bm.t = 0; bm.dir = -bm.dir; bm.fl = 1; }
      const a = bm.dir > 0 ? bm.a : bm.b, b = bm.dir > 0 ? bm.b : bm.a, sh = shiftOf(bm.rec);
      bm.dot.position.lerpVectors(a, b, bm.t).add(sh);
      bm.trail.forEach((m, j) => { m.position.lerpVectors(a, b, Math.max(0, bm.t - 0.035 * (j + 1))).add(sh); m.material.emissive.setHex(bm.dir > 0 ? PAL.ultrasound : 0xffd27f); });
      bm.dot.material.emissive.setHex(bm.dir > 0 ? PAL.ultrasound : 0xffd27f);
    }
    // ИК-луч: импульсы света от источника к детектору; яркость падает с концентрацией (поглощение)
    for (const ry of rays) {
      if (!ry.dot) {
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff6a3d, emissiveIntensity: 1.5 });
        mat.userData.base = { transparent: false, opacity: 1, emissive: mat.emissive.clone(), emissiveIntensity: 1.5 };
        ry.dot = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), mat); ry.dot.userData.noPick = true; root.add(ry.dot);
        ry.curve = new THREE.CatmullRomCurve3(ry.pts, false, 'centripetal', 0.2);
      }
      ry.t = (ry.t + dt * 0.7) % 1;
      ry.dot.position.copy(ry.curve.getPointAt(ry.t)).add(shiftOf(ry.rec));
      const I = Math.max(0, Math.min(1, S.ir)) * (1 - 0.6 * ry.t * (1 - S.ir)), dirty = S.dirty ? 0.45 : 1;
      ry.dot.material.emissiveIntensity = 0.3 + 1.4 * I * dirty;
      for (const o of ry.rec.meshes) { o.material.opacity = 0.15 + 0.5 * S.ir * dirty; }
    }
    // нагрев чувствительного элемента (пеллистор, нагреваемый термометр теплового расходомера)
    for (const r of parts) if (r.sim === 'glow') for (const o of r.meshes) {
      if (faultParts.has(r.pick) || selected === r.pick) continue;
      o.material.emissive.setHex(0xff5a1a); o.material.emissiveIntensity = 0.15 + 1.2 * Math.max(0, Math.min(1, S.heat));
    }
    for (const r of parts) if (r.sim === 'lampOn') for (const o of r.meshes) o.material.emissiveIntensity = S.lampOff ? 0.05 : 1;
    // электрохимический: электроды светятся током реакции — по концентрации у сенсора
    for (const r of parts) if (r.sim === 'ecGlow' && !faultParts.has(r.pick) && selected !== r.pick) for (const o of r.meshes) { o.material.emissive.setHex(PAL.signal); o.material.emissiveIntensity = 0.05 + 1.2 * Math.max(0, Math.min(1, S.gasIn)); }
    for (const r of parts) if (r.sim === 'detMeas' || r.sim === 'detRef') for (const o of r.meshes) {
      if (faultParts.has(r.pick) || selected === r.pick) continue;
      const lvl = r.sim === 'detRef' ? (S.dirty ? 0.45 : 1) : S.ir * (S.dirty ? 0.45 : 1);
      o.material.emissive.setHex(0xff6a3d); o.material.emissiveIntensity = 0.1 + 0.9 * lvl;
    }
    if (gas) {
      const m4 = new THREE.Matrix4(), b = gas.box, half = gas.n / 2, off = shiftOf(gas.owner);
      const nOut = Math.round(half * Math.max(0, Math.min(1, S.gasOut))), nIn = Math.round(half * Math.max(0, Math.min(1, S.gasIn)));
      gas.pts.forEach((q, i) => {
        const show = q.inside ? q.rank < nIn : q.rank < nOut;
        if (!show) { m4.makeTranslation(0, 0, -1e5); gas.m.setMatrixAt(i, m4); return; }
        q.v.set(Math.random() - 0.5, Math.random() - 0.5 + (q.inside ? 0 : 0.12 * (1 - S.clog)), Math.random() - 0.5).multiplyScalar(40 * dt * 3);
        q.p.add(q.v);
        const [y0, y1] = q.inside ? b.in : b.out, R = q.inside ? b.rIn : b.r;
        const dx = q.p.x - b.x, dz = q.p.z - b.z, rr = Math.hypot(dx, dz);
        if (rr > R) { q.p.x = b.x + dx / rr * R; q.p.z = b.z + dz / rr * R; }
        if (q.p.y < y0 || q.p.y > y1) respawn(q, b);
        m4.makeTranslation(q.p.x + off.x, q.p.y + off.y, q.p.z + off.z); gas.m.setMatrixAt(i, m4);
      });
      gas.m.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---------- «Схема»: плоская схема принципа действия на тех же деталях и том же расчёте ----------
   * Камера ortho строго по оси (scheme.view: front — спереди, side — сбоку справа, top — сверху), без вращения: палец
   * и колесо — только сдвиг и масштаб. Сечение — плоскость поперёк взгляда через центр сборки или через scheme.cut
   * (координата по оси взгляда, мм или выражение шаблона; false — без сечения). Заливка — MeshBasicMaterial по виду
   * материала, на обратных гранях (срез) — штриховка 45°; контуры — рёбра EdgesGeometry (25°) и линия сечения.
   * scheme.labels — какие детали подписать на схеме (по умолчанию — все с подписью объёмного вида).
   * Материалы и линии создаются лениво, один раз на сетку, и хранятся в userData (realMat, schemeMat, edges, secLine). */
  let scheme = null, oAnim = null, envSaved = null, secT = 0, leadSvg = null;
  const SCHEME_VIEWS = { front: { dir: [0, 0, 1], up: [0, 1, 0], ax: 'z' }, side: { dir: [1, 0, 0], up: [0, 1, 0], ax: 'x' }, top: { dir: [0, 1, 0], up: [0, 0, -1], ax: 'y' } };
  // плоская заливка: металл — светло-серый, корпус — цвет шаблона приглушённо, среда — голубой, нагрев — красный,
  // электроника — зелёный, чувствительный элемент — янтарный, «+» / «−» — оранжевый / синий (как PAL)
  const FLAT = {
    steel: 0xd3d9e0, steelHi: 0xe3e7ec, cast: 0xcbd1d8, pipe: 0xbac3cd, handle: 0x5d6876, handleEq: 0xe0b65a,
    black: 0x5a626d, rubber: 0x454b53, plastic: 0x7b8694, ptfe: 0xf3f1ea, brass: 0xe2c47c, pcb: 0x5cbf85, lcd: 0xffffff,
    label: 0xffffff, arrow: 0xd9342b, glass: 0xd6e9fb, cell: 0xeeeae0, oil: 0xf3bb6a, oilFill: 0xf6c47e, sense: PAL.sense,
    gasH: 0xff9d74, gasL: 0x8197ff, plug: 0x8b6b52, beam: PAL.ultrasound, ir: PAL.ir, heat: 0xff6a3a, lamp: 0xffe7a3,
    uv: 0xd9c8ff, mirror: 0xeef1f5, mesh: 0xb6bfc9, bead: 0x8f6c55, beadRef: 0x6d737b, liquid: 0x8fd0f7, yellow: 0xf0c94a,
    led: PAL.signal, electrolyte: 0xe6c87c
  };
  const FLAT_OPACITY = { glass: 0.16, oilFill: 0.5, beam: 0.6, ir: 0.6, liquid: 0.45, electrolyte: 0.55 };
  const hatchU = { value: 8 };
  /* срез: у замкнутого тела за плоскостью сечения видна его изнанка (обратные грани) — она и есть сечение, на ней
   * штриховка 45° и тон темнее (как на чертеже); деталь внутри корпуса видна лицевой стороной и остаётся без штриховки.
   * Направление граней — по знаку объёма сетки (closedSign): у вывернутой сетки срез — лицевые грани. У незамкнутых
   * (тело вращения без внутренней стенки, открытый цилиндр, мембрана) изнанка только чуть темнее — ложной штриховки нет.
   * Униформа emissive — пустая: three.js обновляет её у любого материала с полем emissive */
  const HATCH_SEC = '{ float hh = step(0.74, fract((gl_FragCoord.x + gl_FragCoord.y) / hatchStep)); outgoingLight *= mix(0.86, 0.42, hh); }\n';
  const HATCH = { full: 'if (!gl_FrontFacing) ' + HATCH_SEC, inv: 'if (gl_FrontFacing) ' + HATCH_SEC, shell: 'if (!gl_FrontFacing) outgoingLight *= 0.88;\n', none: '' };
  function hatch(m, mode) {
    m.onBeforeCompile = sh => {
      sh.uniforms.hatchStep = hatchU; sh.uniforms.emissive = { value: new THREE.Color() };
      sh.fragmentShader = 'uniform float hatchStep;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', HATCH[mode] + '#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'toir-scheme-' + mode;
  }
  // замкнутая ли сетка (почти каждое ребро — у двух треугольников; вершины сводятся по координатам, швы и полюса не
  // мешают) и куда смотрят грани: 1 — наружу, −1 — вывернута, 0 — не замкнута. Считается один раз на геометрию
  function closedSign(geo) {
    if (geo.userData.closed !== undefined) return geo.userData.closed;
    const pos = geo.attributes.position, idx = geo.index, n = pos ? (idx ? idx.count : pos.count) : 0;
    if (!n || n > 900000) return (geo.userData.closed = 0);
    const ids = new Map(), vid = new Int32Array(pos.count), edges = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const k = Math.round(pos.getX(i) * 100) + ',' + Math.round(pos.getY(i) * 100) + ',' + Math.round(pos.getZ(i) * 100);
      let v = ids.get(k); if (v === undefined) { v = ids.size; ids.set(k, v); } vid[i] = v;
    }
    const at = i => idx ? idx.getX(i) : i, edge = (p, q) => { const key = p < q ? p * 4194304 + q : q * 4194304 + p; edges.set(key, (edges.get(key) || 0) + 1); };
    let vol = 0;
    for (let i = 0; i + 2 < n; i += 3) {
      const i0 = at(i), i1 = at(i + 1), i2 = at(i + 2), p = vid[i0], q = vid[i1], r = vid[i2];
      if (p === q || q === r || p === r) continue;   // вырожденные (полюс тела вращения)
      edge(p, q); edge(q, r); edge(r, p);
      a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
      vol += a.dot(b.cross(c));
    }
    let open = 0; for (const k of edges.values()) if (k === 1) open++;
    return (geo.userData.closed = edges.size > 0 && open / edges.size < 0.02 && vol !== 0 ? Math.sign(vol) : 0);
  }
  function schemeMatOf(o) {
    if (o.userData.schemeMat) return o.userData.schemeMat;
    const real = o.userData.realMat || o.material, kind = real.userData.kind || 'steel';
    let col = FLAT[kind] ?? FLAT.steel;
    if (kind === 'paint') col = new THREE.Color(paintHex ?? MATS.paint.color).lerp(new THREE.Color(0xffffff), 0.45).getHex();
    const op = FLAT_OPACITY[kind];
    const m = new THREE.MeshBasicMaterial({ color: real.map ? 0xffffff : col, map: real.map || null, transparent: op !== undefined, opacity: op ?? 1, toneMapped: false, side: THREE.DoubleSide });
    // подсветку (выбор, неисправность, нагрев, импульсы) пишут tint и расчёт в emissive — schemeFrame переводит её в цвет заливки
    m.emissive = new THREE.Color(0); m.emissiveIntensity = 0;
    m.userData.flat = m.color.clone();
    m.userData.base = { transparent: m.transparent, opacity: m.opacity, emissive: new THREE.Color(0), emissiveIntensity: 0 };
    const sg = m.transparent ? 0 : closedSign(o.geometry);
    hatch(m, m.transparent ? 'none' : sg > 0 ? 'full' : sg < 0 ? 'inv' : 'shell');
    o.userData.schemeMat = m; return m;
  }
  const lineMats = new Map();
  function schemeLineMat(sec, clip, meshMat) {
    const faint = meshMat && meshMat.transparent ? (meshMat.opacity < 0.1 ? 2 : 1) : 0, key = (sec ? 's' : 'e') + (clip ? 'c' : '') + faint;
    let m = lineMats.get(key);
    if (!m) {
      m = new THREE.LineBasicMaterial({ color: sec ? 0x0e1a28 : 0x22344a, transparent: faint > 0, opacity: [1, 0.35, 0.08][faint], toneMapped: false, depthWrite: !faint });
      if (clip) m.clippingPlanes = [cutPlane];
      lineMats.set(key, m);
    }
    return m;
  }
  const noRay = () => {};
  function edgesOf(o) {
    if (!o.userData.edges) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 25), schemeLineMat(false, true, null));
      e.userData.noPick = true; e.raycast = noRay; e.renderOrder = 1;
      o.add(e); o.userData.edges = e; o.userData.posVer = o.geometry.attributes.position.version;
    }
    return o.userData.edges;
  }
  // линия сечения: отрезки пересечения треугольников сетки с плоскостью (в осях сетки)
  const _inv = new THREE.Matrix4(), _pl = new THREE.Plane(), _P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], _d = [0, 0, 0];
  function updateSection(o) {
    let s = o.userData.secLine;
    if (!s) {
      s = new THREE.LineSegments(new THREE.BufferGeometry(), schemeLineMat(true, false, null));
      s.userData.noPick = true; s.userData.sec = true; s.raycast = noRay; s.renderOrder = 2; s.frustumCulled = false;
      o.add(s); o.userData.secLine = s;
    }
    o.updateWorldMatrix(true, false);
    _pl.copy(cutPlane).applyMatrix4(_inv.copy(o.matrixWorld).invert());
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count, out = [];
    for (let i = 0; i + 2 < n; i += 3) {
      for (let j = 0; j < 3; j++) { _P[j].fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j); _d[j] = _pl.distanceToPoint(_P[j]); }
      for (let j = 0; j < 3; j++) {
        const k = (j + 1) % 3; if ((_d[j] < 0) === (_d[k] < 0)) continue;
        const t = _d[j] / (_d[j] - _d[k]), a = _P[j], b = _P[k];
        out.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
      }
      if (out.length % 6) out.length -= 3;
    }
    s.geometry.dispose(); s.geometry = new THREE.BufferGeometry();
    if (out.length) s.geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    s.visible = out.length > 0;
  }
  const schemeCuts = pick => !!scheme && !scheme.noCut && !scheme.show.has(pick);
  function schemeConfig() {
    const cfg = (curTpl && curTpl.scheme) || {}, view = SCHEME_VIEWS[cfg.view] ? cfg.view : 'front', V = SCHEME_VIEWS[view];
    Object.assign(scheme, {
      cfg, view, ax: V.ax, dir: new THREE.Vector3(...V.dir), up: new THREE.Vector3(...V.up),
      hide: new Set(cfg.hide || []), show: new Set(cfg.show || []), noCut: cfg.cut === false, labelSet: Array.isArray(cfg.labels) && cfg.labels.length > 0
    });
  }
  // плоскость сечения: scheme.cut шаблона или центр сборки по оси взгляда (детали из hide не в счёт)
  function schemeCenter() {
    const c = scheme.cfg.cut;
    if (typeof c === 'number' || typeof c === 'string') { try { scheme.c0 = ev(c, lastSc || {}); } catch (e) { scheme.c0 = 0; } }
    else { const b = boxFor(0); scheme.c0 = b.isEmpty() ? 0 : b.getCenter(new THREE.Vector3())[scheme.ax]; }
    if (!Number.isFinite(scheme.c0)) scheme.c0 = 0;
  }
  function schemePlane() {
    let c = scheme.c0;
    if (cut && slice) { const b = boxFor(explodeTo); c += slice < 0 ? slice * (c - b.min[scheme.ax]) : slice * (b.max[scheme.ax] - c); }   // ползунок «Сечение» в схеме сдвигает плоскость
    cutPlane.normal.copy(scheme.dir).negate(); cutPlane.constant = c + 0.5;
    secT = 1; for (const r of parts) r.anchor = null;
  }
  function schemeApply() {
    for (const r of parts) for (const o of r.meshes) {
      if (o.userData.noPick || o.isInstancedMesh) continue;
      if (!o.userData.realMat) o.userData.realMat = o.material;
      o.material = schemeMatOf(o);
      edgesOf(o).visible = true;
      o.userData.secKey = '';
    }
    for (const r of parts) r.anchor = null;
    secT = 1;
  }
  function schemeRestore() {
    for (const r of parts) for (const o of r.meshes) {
      if (o.userData.realMat) o.material = o.userData.realMat;
      if (o.userData.edges) o.userData.edges.visible = false;
      if (o.userData.secLine) o.userData.secLine.visible = false;
    }
  }
  function frameScheme(t = explodeTo, anim = false) {
    const pbox = prin ? (prin.fit ? prin.fit.clone() : boxOfPicks(prin.focus, t)) : null, usePrin = pbox && !pbox.isEmpty();
    const lbox = !usePrin && !isolated && lookSet ? boxOfPicks(lookSet, t) : null;
    const box = usePrin ? pbox : isolated ? boxOfPicks(new Set([isolated]), t) : lbox && !lbox.isEmpty() ? lbox : boxFor(t);
    if (box.isEmpty()) return;
    if (!insetManual) autoInset();
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, hv = Math.max(80, h - insetTop - insetBot);
    const up = scheme.up, rt = new THREE.Vector3().crossVectors(scheme.dir.clone().negate(), up).normalize(), c = box.getCenter(new THREE.Vector3());
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const d = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
      const u = d.dot(rt), v = d.dot(up); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const m = usePrin ? 1.1 / prin.zoom : 1.14, upp = Math.max((u1 - u0) * m / w, (v1 - v0) * m / hv, 1e-3);
    // центр рамки — посередине видимой полосы между кнопками сверху и током снизу
    const target = c.addScaledVector(rt, (u0 + u1) / 2).addScaledVector(up, (v0 + v1) / 2 + (insetTop - insetBot) / 2 * upp);
    scheme.D = box.getBoundingSphere(new THREE.Sphere()).radius * 4 + 200; scheme.fitUpp = upp;
    if (anim && scheme.target) oAnim = { t0: scheme.target.clone(), t1: target, u0: scheme.upp, u1: upp, k: 0 };
    else { oAnim = null; scheme.target = target; scheme.upp = upp; applyOcam(); }
  }
  function applyOcam() {
    if (!scheme || !scheme.target) return;
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, u = scheme.upp;
    ocam.left = -w / 2 * u; ocam.right = w / 2 * u; ocam.top = h / 2 * u; ocam.bottom = -h / 2 * u;
    ocam.up.copy(scheme.up); ocam.position.copy(scheme.target).addScaledVector(scheme.dir, scheme.D); ocam.lookAt(scheme.target);
    ocam.near = 0.1; ocam.far = scheme.D * 2 + 10; ocam.zoom = 1; ocam.updateProjectionMatrix(); ocam.updateMatrixWorld();
  }
  function schemeCamStep(dt) {
    if (!oAnim) return;
    oAnim.k = Math.min(1, oAnim.k + dt * 2.6);
    const e = oAnim.k * oAnim.k * (3 - 2 * oAnim.k);
    scheme.target = oAnim.t0.clone().lerp(oAnim.t1, e); scheme.upp = oAnim.u0 + (oAnim.u1 - oAnim.u0) * e;
    if (oAnim.k >= 1) oAnim = null;
    applyOcam();
  }
  // каждый кадр: подсветка → цвет заливки; раз в 0,2 с — линии сечения у сдвинувшихся деталей и рёбра у меняющих форму
  function schemeFrame(dt) {
    for (const r of parts) for (const o of r.meshes) {
      const m = o.material, f = m.userData.flat; if (!f) continue;
      const e = m.emissive;
      if (e.r + e.g + e.b < 0.01 || !(m.emissiveIntensity > 0)) m.color.copy(f);
      else m.color.copy(f).lerp(e, Math.min(0.85, m.emissiveIntensity * 0.75));
    }
    if ((secT += dt) < 0.2) return;
    secT = 0;
    const pk = cutPlane.normal.toArray().join() + cutPlane.constant.toFixed(2);
    for (const r of parts) {
      if (!r.group.visible) continue;
      const cuts = schemeCuts(r.pick);
      for (const o of r.meshes) {
        if (!o.userData.schemeMat || o.material !== o.userData.schemeMat) continue;
        const ver = o.geometry.attributes.position.version, live = ver !== o.userData.posVer;
        if (live && o.userData.edges) { const g = o.userData.edges.geometry; g.dispose(); o.userData.edges.geometry = new THREE.EdgesGeometry(o.geometry, 25); o.userData.posVer = ver; }
        if (!cuts) { if (o.userData.secLine) o.userData.secLine.visible = false; continue; }
        o.updateWorldMatrix(true, false);
        const key = pk + o.matrixWorld.elements.map(x => x.toFixed(2)).join();
        if (key !== o.userData.secKey || live) { updateSection(o); o.userData.secKey = key; r.anchor = null; }
      }
    }
  }
  // точка выноски: у разрезанной детали — точка линии сечения, ближайшая к центру её рамки (выноска упирается в срез),
  // иначе — такая же вершина оставшейся части (у дуги трубки Бурдона центр рамки пустой). В осях группы детали;
  // сбрасывается при смене сечения
  function anchorOf(r) {
    if (r.anchor) return r.anchor;
    r.group.updateWorldMatrix(true, true);
    const c = r.center.clone().add(r.group.position), v = new THREE.Vector3(), best = new THREE.Vector3();
    let bd = Infinity;
    const cuts = schemeCuts(r.pick), secs = cuts ? r.meshes.map(o => o.userData.secLine).filter(x => x && x.visible && x.geometry.attributes.position) : [];
    for (const sl of secs) {
      const pos = sl.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 2000))) {
        v.fromBufferAttribute(pos, i).applyMatrix4(sl.matrixWorld);
        const d = v.distanceToSquared(c); if (d < bd) { bd = d; best.copy(v); }
      }
    }
    if (!secs.length) for (const o of r.meshes) {
      const pos = o.geometry.attributes.position; if (!pos || o.isInstancedMesh) continue;
      const stepN = Math.max(1, Math.floor(pos.count / 3000));
      for (let i = 0; i < pos.count; i += stepN) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (cuts && cutPlane.distanceToPoint(v) < 0) continue;
        const d = v.distanceToSquared(c); if (d < bd) { bd = d; best.copy(v); }
      }
    }
    r.anchor = bd < Infinity ? r.group.worldToLocal(best) : r.center.clone().add(r.group.position).applyMatrix4(new THREE.Matrix4().copy(r.group.matrixWorld).invert());
    return r.anchor;
  }
  // подписи «Схемы» — сбоку от детали с выноской: слева от середины кадра — влево, справа — вправо
  const SVGNS = 'http://www.w3.org/2000/svg';
  function placeLabelsScheme(w, h, placed) {
    if (!leadSvg || leadSvg.parentNode !== labels) {
      leadSvg = document.createElementNS(SVGNS, 'svg'); leadSvg.setAttribute('class', 'lead3d'); leadSvg.setAttribute('aria-hidden', 'true');
      leadSvg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none';
      labels.prepend(leadSvg);
    }
    leadSvg.style.display = '';
    const items = [];
    for (const p of byPick.values()) {
      if (!p.el) continue;
      const hide = () => { p.el.hidden = true; if (p.lead) p.lead.style.display = 'none'; };
      const r = p.items.find(x => x.group.visible);
      if (!r || isolated || (scheme.labelSet && !p.schemeLabel && selected !== p.id) || (prin && roleOf(p.id) !== 'focus' && selected !== p.id)) { hide(); continue; }
      tmp.copy(anchorOf(r)).applyMatrix4(r.group.matrixWorld).project(cam);
      if (Math.abs(tmp.x) > 1 || Math.abs(tmp.y) > 1) { hide(); continue; }
      items.push({ p, x: (tmp.x + 1) / 2 * w, y: (1 - tmp.y) / 2 * h, hide });
    }
    items.sort((a, b) => (b.p.id === selected) - (a.p.id === selected) || a.y - b.y);
    for (const it of items) {
      const p = it.p, lw = p.el.offsetWidth || 90, lh = p.el.offsetHeight || 26;
      p.el.classList.toggle('on', selected === p.id);
      let rect = null;
      const first = it.x < w / 2 ? -1 : 1;
      for (const side of [first, -first]) {
        const l = THREE.MathUtils.clamp(side < 0 ? it.x - 22 - lw : it.x + 22, 4, w - lw - 4);
        for (const k of [0, -1, 1, -2, 2, -3, 3]) {
          const y = it.y + k * (lh + 4), q = { l, r: l + lw, t: y - lh / 2, b: y + lh / 2, side };
          if (clampRect(q, h) === null) continue;
          if (placed.find(o => q.l < o.r + 3 && q.r > o.l - 3 && q.t < o.b + 2 && q.b > o.t - 2)) continue;
          rect = q; break;
        }
        if (rect) break;
      }
      if (!rect) { it.hide(); continue; }
      placed.push(rect);
      p.el.hidden = false;
      p.el.style.transform = `translate(${rect.l.toFixed(1)}px, ${rect.t.toFixed(1)}px)`;
      if (!p.lead || p.lead.parentNode !== leadSvg) {
        p.lead = document.createElementNS(SVGNS, 'g');
        p.lead.innerHTML = '<line stroke="#1d2e44" stroke-width="1" stroke-opacity="0.8"/><circle r="2.6" fill="#1d2e44"/>';
        leadSvg.appendChild(p.lead);
      }
      const ex = rect.side < 0 ? Math.min(rect.r, it.x) : Math.max(rect.l, it.x), ey = (rect.t + rect.b) / 2;
      const [ln, dot] = p.lead.children;
      ln.setAttribute('x1', it.x.toFixed(1)); ln.setAttribute('y1', it.y.toFixed(1)); ln.setAttribute('x2', ex.toFixed(1)); ln.setAttribute('y2', ey.toFixed(1));
      dot.setAttribute('cx', it.x.toFixed(1)); dot.setAttribute('cy', it.y.toFixed(1));
      p.lead.style.display = '';
    }
  }
  // сдвиг и масштаб пальцами и колесом (вращения нет); касание детали — как обычно (pointerup ниже)
  const ptrs = new Map();
  const rel = e => { const rc = canvas.getBoundingClientRect(); return { x: e.clientX - rc.left, y: e.clientY - rc.top }; };
  function zoomAt(px, py, k, nx = px, ny = py) {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, rt = new THREE.Vector3().crossVectors(scheme.dir.clone().negate(), scheme.up).normalize();
    const u = scheme.upp, nu = THREE.MathUtils.clamp(u * k, scheme.fitUpp / 15, scheme.fitUpp * 4);
    const wp = scheme.target.clone().addScaledVector(rt, (px - w / 2) * u).addScaledVector(scheme.up, -(py - h / 2) * u);
    scheme.target = wp.addScaledVector(rt, -(nx - w / 2) * nu).addScaledVector(scheme.up, (ny - h / 2) * nu); scheme.upp = nu;
    oAnim = null; applyOcam();
  }
  canvas.addEventListener('pointerdown', e => { if (!scheme) return; ptrs.set(e.pointerId, rel(e)); oAnim = null; });
  canvas.addEventListener('pointermove', e => {
    if (!scheme || !ptrs.has(e.pointerId)) return;
    const prev = ptrs.get(e.pointerId), cur = rel(e);
    if (ptrs.size === 1) zoomAt(prev.x, prev.y, 1, cur.x, cur.y);
    else if (ptrs.size === 2) {
      const other = [...ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(cur.x - other.x, cur.y - other.y);
      zoomAt((prev.x + other.x) / 2, (prev.y + other.y) / 2, d1 > 1 && d0 > 1 ? d0 / d1 : 1, (cur.x + other.x) / 2, (cur.y + other.y) / 2);
    }
    ptrs.set(e.pointerId, cur);
  });
  for (const ev0 of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(ev0, e => ptrs.delete(e.pointerId));
  canvas.addEventListener('wheel', e => { if (!scheme) return; e.preventDefault(); const p = rel(e); zoomAt(p.x, p.y, Math.exp(e.deltaY * 0.0015)); }, { passive: false });
  let schemeWas = null;
  function setScheme(on) {
    on = !!on;
    if (on === !!scheme) return;
    if (on) {
      schemeWas = { prin: prinRaw, isolated, explodeTo, lookSet };
      scheme = {};
      schemeConfig(); schemeApply(); applyLook(); schemeCenter(); updateSlice();
      envSaved = scene.environment; scene.environment = null;
      hatchU.value = Math.max(5, Math.round(7 * renderer.getPixelRatio()));
      controls.enabled = false; camAnim = null; cam = ocam;
      if (stageEl) stageEl.classList.add('scheme3d');
      frameScheme(explodeTo, false);
    } else {
      schemeRestore(); scheme = null; oAnim = null; ptrs.clear();
      scene.environment = envSaved; controls.enabled = true; cam = camera;
      if (stageEl) stageEl.classList.remove('scheme3d');
      if (leadSvg) leadSvg.style.display = 'none';
      updateSlice(); applyLook();
      // камера объёмного вида не трогалась; если в схеме сменили шаг, деталь крупно или разнесение — кадр заново
      const w0 = schemeWas || {};
      if (w0.prin !== prinRaw || w0.isolated !== isolated || w0.explodeTo !== explodeTo || w0.lookSet !== lookSet) frame(explodeTo, true, !prin && !isolated);
    }
    keep = null;
  }

  /* ---------- выбор детали касанием ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', e => {
    down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  });
  canvas.addEventListener('pointercancel', () => { down = null; });
  canvas.addEventListener('pointermove', e => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down = null;
  });
  canvas.addEventListener('pointerup', e => {
    const start = down; down = null;
    if (!start || e.pointerId !== start.id || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) return;
    const rc = canvas.getBoundingClientRect();
    ndc.set((e.clientX - rc.left) / rc.width * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const clipped = h => { const u = h.object.userData; if ((scheme ? !scheme.show.has(u.pick) : cut || prin?.cut || u.cutaway) && cutPlane.distanceToPoint(h.point) < 0) return true; return !scheme && !cut && !prin?.cut && u.win > 0 && h.point.z > 0.5 && Math.abs(h.point.x) < u.win && (u.winTop === null || u.winTop === undefined || h.point.y < u.winTop); };
    const hits = ray.intersectObjects(parts.filter(r => r.group.visible).map(r => r.group), true).filter(h => h.object.isMesh && !h.object.userData.noPick && h.object.visible && !clipped(h) && !(xray && !isolated && h.object.userData.shell) && !h.object.userData.ghost);
    const pick = hits.length ? hits[0].object.userData.pick : null;
    if (isolated && !pick) api.isolate(null);
    select(pick); api.onPick && api.onPick(pick);
  });
  function select(id) { selected = id || null; }

  /* ---------- цикл ---------- */
  const clock = new THREE.Clock();
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ins = insetTop + ':' + insetBot;
    if (camera.userData.w !== w || camera.userData.h !== h || camera.userData.inset !== ins) {
      if (camera.userData.w !== w || camera.userData.h !== h) {
        renderer.setPixelRatio(pixelRatio(w, h));
        camera.userData.w = w; camera.userData.h = h;
      }
      // подпись сверху и ток снизу: рисуем часть «высокого» кадра — центр модели посередине видимой области между ними
      const d = insetTop - insetBot, H2 = h + Math.abs(d);
      renderer.setSize(w, h, false); camera.aspect = w / H2;
      if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
      if (d) camera.setViewOffset(w, H2, 0, d > 0 ? 0 : -d, w, h); else camera.clearViewOffset();
      camera.userData.inset = ins; camera.updateProjectionMatrix();
    }
    if (scheme) applyOcam();
  }
  let paused = false, raf = 0, lost = false;
  // контур: выбранная деталь без разреза и окна (маска контура не знает плоскостей отсечения)
  function outlineTargets() {
    if (lite || scheme || !selected || isolated || cut || (prin && prin.cut)) return null;
    const out = [];
    for (const r of parts) if (r.pick === selected && r.group.visible && !r.cutaway && !(r.win > 0)) r.group.traverse(o => { if (o.isMesh && !o.userData.ghost && !o.userData.noPick) out.push(o); });
    return out.length ? out : null;
  }
  // мало кадров 4 с подряд (меньше 24 в секунду) — облегчённый режим: без контура, меньший буфер
  let fpsAcc = 0, fpsN = 0;
  function watchFps(dt) {
    if (lite || paused) return;
    fpsAcc += dt; fpsN++;
    if (fpsAcc >= 4) { const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; if (fps < 24) { lite = true; camera.userData.w = 0; resize(); } }
  }
  function step(dt, force) {
    const t = clock.elapsedTime;
    if (!onScreen && !force) return;   // модель ушла с экрана (прокрутили к вкладкам) — не рисуем
    resize();
    explodeT += (explodeTo - explodeT) * Math.min(1, dt * 6);
    if (Math.abs(explodeTo - explodeT) < 0.002) explodeT = explodeTo;
    const e = explodeT * explodeT * (3 - 2 * explodeT);
    for (const r of parts) r.group.position.copy(r.home).addScaledVector(r.ex, e);
    camStep(dt); tint(t); simFrame(dt);
    if (scheme) schemeFrame(dt); else controls.update();
    // Облако, световые импульсы и следы находятся непосредственно в root.
    if (isolated) for (const m of root.children) if (m.isMesh) m.visible = false;
    shadow.m.visible = !isolated && !prin && !scheme && parts.length > 0;
    shadow.m.position.y = shadow.y0 + (shadow.y1 - shadow.y0) * e;
    const ol = outlineTargets();
    if (ol) { ensureComposer(); outline.selectedObjects = ol; composer.render(dt); }
    else renderer.render(scene, cam);
    watchFps(dt);
    placeLabels();
    if ((chartT += dt) > 0.1 || force) { chartT = 0; drawChart(); }
  }
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; schedule(); }).observe(canvas);
  function loop() {
    raf = requestAnimationFrame(loop);
    step(Math.min(0.05, clock.getDelta()));
  }
  function schedule() {
    cancelAnimationFrame(raf);
    if (!document.hidden && !paused && !lost && onScreen) { clock.getDelta(); loop(); }
  }
  document.addEventListener('visibilitychange', schedule);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; schedule(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; schedule(); });
  schedule();

  Object.assign(api, {
    build,
    setExplode(on) { explodeTo = on ? 1 : 0; updateSlice(); frame(explodeTo, true, true); },
    setCut(on) { cut = !!on; updateSlice(); applyLook(); },
    setSlice(fraction) { slice = THREE.MathUtils.clamp(fraction, -0.95, 1); updateSlice(); },
    isolate(id) {
      isolated = byPick.has(id) ? id : null;
      if (!isolated) for (const m of root.children) if (m.isMesh) m.visible = true;
      applyLook(); updateSlice(); keep = null;
      frame(explodeTo, true, false);
    },
    reframe() { keep = null; frame(explodeTo, true, !prin && !isolated); },
    setXray(on) { xray = !!on; applyLook(); },
    // «Схема»: плоская схема на тех же деталях; выход возвращает материалы, камеру, сечение и свет
    setScheme,
    setLabels(on) { showLabels = !!on; },
    select, setSim,
    // неисправность на одной детали из повтора: «pp#1» — пара датчиков пути 2 (номер повтора k; у одного луча — последний есть)
    setFaultParts(ids) {
      faultParts = new Set(); faultRecs = new Set();
      for (const id of ids || []) {
        const [pick, kk] = String(id).split('#');
        if (kk === undefined) { faultParts.add(pick); continue; }
        const items = byPick.has(pick) ? byPick.get(pick).items : [], kmax = Math.max(0, ...items.map(r => r.k));
        items.filter(r => r.k === Math.min(Number(kk), kmax)).forEach(r => faultRecs.add(r));
      }
    },
    focus(ids) { focusSet = new Set(ids || []); },
    reset() { frame(explodeTo, true, false); },
    // кадр по набору деталей (крупно прибор без трубы); null — снова вся сборка
    look(ids, anim = true) { lookSet = ids && ids.length ? new Set(ids) : null; frame(explodeTo, anim, false); },
    info(id) { return byPick.get(id) || null; },
    picks() { return [...byPick.values()].filter(p => p.items.some(r => !['plugH','plugL'].includes(r.sim))).map(p => ({ id: p.id, name: p.name, doc: p.doc })); },
    // для проверки без анимации (Playwright): остановить цикл и шагать вручную; сколько деталей уходит в разнесённом виде
    pause(on) { paused = !!on; schedule(); },
    tick(dt = 1 / 30, n = 1) { for (let i = 0; i < n; i++) step(dt, true); },
    // принцип работы: шаг шаблона (tpl.principle[i]) или null — выйти; камера наезжает на детали шага
    // поля кадра сверху и снизу (подпись шага и ток); 0 — снова по кнопкам вида и току (autoInset)
    setInsetTop(px, bot) { insetManual = (px || 0) > 0 || (bot || 0) > 0; insetTop = Math.max(0, Math.round(px || 0)); insetBot = Math.max(0, Math.round(bot || 0)); if (!insetManual) autoInset(); resize(); },
    setPrinciple(stepDef) {
      prinRaw = stepDef || null; prin = prinRaw ? evalPrin(prinRaw) : null; keep = null;
      updateSlice(); makePins(); applyLook(); drawChart();
      if (prin || scheme) frame(explodeTo, true, false); else if (home) camAnim = { p0: camera.position.clone(), t0: controls.target.clone(), p1: home.pos.clone(), t1: home.target.clone(), k: 0 };
    },
    explodeStats() { return { parts: parts.length, moving: parts.filter(r => r.ex.lengthSq() > 1).length }; },
    // сборка из деталей: экземпляры, их детали и порты в мире (для проверки в Playwright)
    assembly() { return assembly.map(i => ({ id: i.id, detail: i.detail, docked: i.dockedTo || null, ports: Object.fromEntries(Object.entries(i.ports).map(([k, p]) => [k, { p: p.p.toArray(), n: p.n.toArray() }])) })); },
  });
  Object.defineProperty(api, 'isolated', { get: () => isolated });
  Object.defineProperty(api, 'lite', { get: () => lite });
  Object.defineProperty(api, 'scheme', { get: () => scheme ? scheme.view : null });
  Object.defineProperty(api, 'cameraState', { get: () => ({ position: camera.position.toArray(), distance: controls.getDistance() }) });
  Object.defineProperty(api, 'triangles', { get: () => renderer.info.render.triangles });
  return api;
}
