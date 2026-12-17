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
 * Приёмы просмотра (разнесённый вид, разрез, рентген, подписи) — по мотивам machine-skill (MIT, AirsupHQ),
 * код свой. three.js r170 лежит в js/vendor/three — без сети. */
import * as THREE from '../vendor/three/three.module.min.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';

const MATS = {
  steel:    { color: 0xa9b4c2, metalness: 0.55, roughness: 0.38 },
  steelHi:  { color: 0xd8e0ea, metalness: 0.7,  roughness: 0.25 },
  cast:     { color: 0xb8c0c9, metalness: 0.45, roughness: 0.55 },
  pipe:     { color: 0x6f7c8c, metalness: 0.45, roughness: 0.5 },
  paint:    { color: 0x3d6fa8, metalness: 0.2,  roughness: 0.45 },
  handle:   { color: 0x2b3440, metalness: 0.3,  roughness: 0.5 },
  handleEq: { color: 0xd9a33a, metalness: 0.3,  roughness: 0.45 },
  black:    { color: 0x1d232b, metalness: 0.1,  roughness: 0.7 },
  rubber:   { color: 0x15191e, metalness: 0,    roughness: 0.9 },
  plastic:  { color: 0x2f3946, metalness: 0.05, roughness: 0.65 },
  brass:    { color: 0xc9a24a, metalness: 0.8,  roughness: 0.3 },
  pcb:      { color: 0x1f6b45, metalness: 0.1,  roughness: 0.6 },
  lcd:      { color: 0xffffff, metalness: 0,    roughness: 0.9 },
  label:    { color: 0xe9eef5, metalness: 0.1,  roughness: 0.6 },
  arrow:    { color: 0xd9342b, metalness: 0.1,  roughness: 0.5 },
  glass:    { color: 0x9fc6ff, metalness: 0,    roughness: 0.05, transparent: true, opacity: 0.22 },
  cell:     { color: 0xe7e2d6, metalness: 0.1,  roughness: 0.5 },
  oil:      { color: 0xf0a24a, metalness: 0,    roughness: 0.4, emissive: 0x4a2a05 },
  gasH:     { color: 0xff8a5c, metalness: 0,    roughness: 0.6, emissive: 0x3a1206 },
  gasL:     { color: 0x5ca8ff, metalness: 0,    roughness: 0.6, emissive: 0x061a3a },
  plug:     { color: 0x4a3524, metalness: 0,    roughness: 0.95 },
  beam:     { color: 0x7fe3ff, metalness: 0,    roughness: 0.3, emissive: 0x2a8fb0, transparent: true, opacity: 0.55 },
  ir:       { color: 0xff6a3d, metalness: 0,    roughness: 0.3, emissive: 0xb0301a, transparent: true, opacity: 0.6 },
  heat:     { color: 0xff7a3d, metalness: 0.2,  roughness: 0.4, emissive: 0x5a1a05 },
  lamp:     { color: 0xfff1c2, metalness: 0,    roughness: 0.2, emissive: 0xffc25a },
  uv:       { color: 0xd9c8ff, metalness: 0,    roughness: 0.2, emissive: 0x7a4dff },
  mirror:   { color: 0xe8edf3, metalness: 0.95, roughness: 0.08 },
  mesh:     { color: 0x8c96a3, metalness: 0.6,  roughness: 0.75 },
  bead:     { color: 0x5a3c2a, metalness: 0.1,  roughness: 0.6 },
  beadRef:  { color: 0x3a3f46, metalness: 0.1,  roughness: 0.6 },
  liquid:   { color: 0x3f86c9, metalness: 0,    roughness: 0.2, transparent: true, opacity: 0.18 },
  yellow:   { color: 0xe8b62c, metalness: 0.25, roughness: 0.45 },
  led:      { color: 0x46d47a, metalness: 0,    roughness: 0.4, emissive: 0x1c7a3c },
  electrolyte: { color: 0xd9b25c, metalness: 0, roughness: 0.3, transparent: true, opacity: 0.45 }
};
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 1, 10000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.rotateSpeed = 0.8;
  scene.add(new THREE.HemisphereLight(0xdfeaff, 0x1a2230, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(300, 500, 400); scene.add(key);
  const rim = new THREE.DirectionalLight(0x88aaff, 0.9); rim.position.set(-400, 200, -300); scene.add(rim);

  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.5);   // оставляет z ≤ 0,5: передняя половина снята
  const root = new THREE.Group(); scene.add(root);
  let parts = [];        // { id, pick, group, home, ex, sim, shell, meshes, center, win }
  let byPick = new Map(); // pick → { name, info, search, label, items: [] }
  let explodeT = 0, explodeTo = 0, cut = false, xray = false, showLabels = false;
  let selected = null, faultParts = new Set(), focusSet = new Set();
  let lcdCanvas = null, lcdTex = null, lcdText = '', lcdMax = 4;
  let flow = null, flowSpeed = 0, defl = 0, eqOpen = false, plugs = { H: false, L: false };
  let beams = [], gas = null, rays = [], vort = null;
  let curValues = {}, curTpl = null, paintHex = null, docNames = {};
  const S = { beams: [], gasOut: 0, gasIn: 0, ir: 1, heat: 0, vortexF: 0, clog: 0 };   // состояние анимаций от стенда
  let home = null;
  const api = { onPick: null };
  const V0 = new THREE.Vector3();

  /* ---------- сборка из шаблона ---------- */
  function scopeOf(tpl, values) {
    const sc = {};
    for (const p of tpl.params) if (!p.text) sc[p.id] = Number(values[p.id] ?? p.def);
    sc.Math = Math; sc.PI = Math.PI; sc.boff = boff; sc.k = 0;
    for (const [k, e] of Object.entries(tpl.vars || {})) sc[k] = ev(e, sc);
    return sc;
  }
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
    const m = new THREE.MeshStandardMaterial(base);
    if (name === 'lcd') {
      if (!lcdCanvas) { lcdCanvas = document.createElement('canvas'); lcdCanvas.width = 256; lcdCanvas.height = 150; lcdTex = new THREE.CanvasTexture(lcdCanvas); lcdTex.colorSpace = THREE.SRGBColorSpace; }
      m.map = lcdTex; m.emissive = new THREE.Color(0x223322); m.emissiveMap = lcdTex; m.emissiveIntensity = 0.6;
    }
    m.userData.base = { transparent: !!m.transparent, opacity: m.opacity, emissive: m.emissive.clone(), emissiveIntensity: m.emissiveIntensity };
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
    for (const p of tpl.parts) {
      const reps = p.repeat !== undefined ? Math.max(0, Math.min(64, Math.round(ev(p.repeat, sc)))) : 1;
      for (let k = 0; k < reps; k++) { setK(k); buildPart(p, sc, named, reps > 1 ? '_' + k : ''); }
      setK(0);
    }
    autoExplode(tpl, sc);
    makeLabels();
    applyLook(); drawLcd(lcdText || '');
    // сборка заметно поменялась (другое исполнение, отдельный конвертор) — камера отъезжает, чтобы всё влезло
    const rad = boxFor(explodeTo).getBoundingSphere(new THREE.Sphere()).radius;
    if (!home) { resize(); frame(0); }
    else if (lastRad && Math.abs(rad - lastRad) / lastRad > 0.06) frame(explodeTo, true, false);
    lastRad = rad;
  }
  let lastRad = 0;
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
      const rec = { id: p.id + suffix + (offs.length > 1 ? '_' + i : ''), pick, group: g, home: hp, ex, explicit, sim: p.sim, shell: !!p.shell, cutaway: !!p.cutaway, win, winTop, meshes: ms, center: c, spin: ms.spin, spinAxis: ms.spinAxis };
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
    for (const r of parts) r.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map && o.material.map !== lcdTex) o.material.map.dispose(); o.material.dispose(); } });
    if (gas) { gas.m.geometry.dispose(); gas.m.material.dispose(); }
    for (const bm of beams) if (bm && bm.dot) { bm.dot.geometry.dispose(); bm.dot.material.dispose(); }
    for (const ry of rays) if (ry.dot) { ry.dot.geometry.dispose(); ry.dot.material.dispose(); }
    root.clear(); parts = []; byPick = new Map(); flow = null; beams = []; rays = []; gas = null; vort = null;
    if (labels) labels.innerHTML = '';
  }
  // поток: частицы идут по линиям тока. mode (выражение шаблона): 0 — прямая труба (ультразвук), 1 — через отверстия
  // пластины (n отверстий радиуса rh на окружности rc: струи сжимаются к отверстиям и ускоряются), 2 — обтекание
  // осредняющей напорной трубки шириной bar, 3 — тело обтекания шириной bar: за ним вихревая дорожка Кармана.
  // Цвет — давление: тёплый (как газ в линии «+») до элемента, холодный («−») за ним; для mode 0 — цвет жидкости.
  function makeFlow(g, r, len, cfg, sc) {
    const n = 160, geo = new THREE.SphereGeometry(Math.max(1.2, r * 0.042), 8, 6);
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
    const seeds = []; for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * r * 0.86, y = Math.cos(a) * rr, z = Math.sin(a) * rr;
      let h = 0, best = 1e9; holes.forEach((q, j) => { const d = (q.y - y) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; h = j; } });
      seeds.push({ x: (Math.random() - 0.5) * len, y, z, j: 0.85 + 0.3 * Math.random(), h });
    }
    g.add(m);
    flow = { m, seeds, len, r, D: 2 * r, mode, holes, bar: cfg.bar !== undefined ? ev(cfg.bar, sc) : r * 0.3, xb: cfg.x !== undefined ? ev(cfg.x, sc) : 0,
      cell: holes.length > 1 ? r * 0.55 : r * 0.86, hi: new THREE.Color(MATS.gasH.color), lo: new THREE.Color(MATS.gasL.color), liq: new THREE.Color(cfg.color ? Number(cfg.color) : 0x8fd0ff), t: 0 };
    if (mode === 3) makeVortex(g, r);
  }
  const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  // где частица (с исходным местом s) в точке x: y, z, ускорение, давление 0…1
  function flowAt(s, x) {
    const f = flow, D = f.D;
    if (f.mode === 1) {
      const q = f.holes[s.h] || { y: 0, z: 0, r: f.r * 0.6 }, k = Math.min(1, q.r * 0.85 / f.cell);
      let w, p;
      if (x < 0) { w = Math.exp(-((x / (0.5 * D)) ** 2)); p = 1 - 0.25 * w; }
      else if (x < 0.4 * D) { w = 1; p = 0.75 - 0.75 * sm(x / (0.4 * D)); }
      else { w = 1 - sm((x - 0.4 * D) / (2.2 * D)); p = 0.35 * (1 - w); }
      const kk = 1 - w + w * k, y = q.y + (s.y - q.y) * kk, z = q.z + (s.z - q.z) * kk;
      return { y: s.y + (y - s.y), z, v: 1 / Math.max(0.18, kk * kk), p };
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
    const mat = new THREE.MeshStandardMaterial({ color: 0xffc35a, emissive: 0x6a4200, roughness: 0.5 });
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
    for (const p of byPick.values()) {
      if (!p.label) continue;
      const d = document.createElement('button'); d.type = 'button'; d.className = 'lbl3d' + (p.doc ? ' doc' : ''); d.textContent = p.name; d.dataset.pick = p.id;
      d.addEventListener('click', e => { e.stopPropagation(); select(p.id); api.onPick && api.onPick(p.id); });
      labels.appendChild(d); p.el = d;
    }
  }
  const tmp = new THREE.Vector3();
  function placeLabels() {
    if (!labels) return;
    labels.hidden = !showLabels;
    if (!showLabels) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, placed = [];
    const order = [...byPick.values()].filter(p => p.el).sort((a, b) => (b.id === selected) - (a.id === selected));
    for (const p of order) {
      const r = p.items[0];
      tmp.copy(r.center).add(r.group.position);
      if ((cut || r.cutaway) && tmp.z > 40 && r.shell) { p.el.hidden = true; continue; }
      tmp.project(camera);
      const off = tmp.z > 1 || Math.abs(tmp.x) > 1.05 || Math.abs(tmp.y) > 1.05;
      p.el.classList.toggle('on', selected === p.id);
      if (off) { p.el.hidden = true; continue; }
      const x = (tmp.x + 1) / 2 * w, y = (1 - tmp.y) / 2 * h, lw = p.el.offsetWidth || 90, lh = 26;
      const rect = { l: x - lw / 2, r: x + lw / 2, t: y - lh / 2, b: y + lh / 2, sel: selected === p.id };
      // подписи не наезжают друг на друга: при наложении остаётся выбранная или та, что выше в списке шаблона
      const clash = placed.find(q => rect.l < q.r + 4 && rect.r > q.l - 4 && rect.t < q.b + 2 && rect.b > q.t - 2);
      if (clash && !rect.sel) { p.el.hidden = true; continue; }
      p.el.hidden = false; placed.push(rect);
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  /* ---------- вид ---------- */
  function applyLook() {
    for (const r of parts) {
      const win = !cut && !r.cutaway && r.win > 0 ? windowPlanes(r.win, r.winTop) : null;
      r.group.traverse(o => {
        if (!o.isMesh) return;
        const m = o.material, b = m.userData.base;
        m.clippingPlanes = cut || r.cutaway ? [cutPlane] : win;
        m.clipIntersection = !!win;
        m.side = cut || r.cutaway || win || o.userData.double || o.geometry.type === 'RingGeometry' || o.geometry.type === 'LatheGeometry' ? THREE.DoubleSide : THREE.FrontSide;
        const ghost = xray && r.shell;
        m.transparent = ghost || b.transparent; m.opacity = ghost ? 0.14 : b.opacity; m.depthWrite = !ghost && !b.transparent;
        m.needsUpdate = true;
      });
    }
  }
  function tint(t) {
    const pulse = 0.55 + 0.45 * Math.sin(t * 5);
    for (const r of parts) for (const o of r.meshes) {
      const m = o.material, b = m.userData.base;
      if (faultParts.has(r.pick)) { m.emissive.setHex(0xff3b2f); m.emissiveIntensity = 0.35 + 0.45 * pulse; }
      else if (selected === r.pick) { m.emissive.setHex(0x2f7dff); m.emissiveIntensity = 0.55; }
      else if (focusSet.has(r.pick)) { m.emissive.setHex(0xf0a24a); m.emissiveIntensity = 0.5; }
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
  function frame(t = explodeTo, anim = false, keepDir = false) {
    const box = boxFor(t), s = box.getBoundingSphere(new THREE.Sphere());
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, asp = w / h;
    const vf = THREE.MathUtils.degToRad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * asp);
    const dist = s.radius / Math.sin(Math.min(vf, hf) / 2) * 0.86;
    const dir = keepDir ? camera.position.clone().sub(controls.target).normalize() : new THREE.Vector3(0.75, 0.32, 1).normalize();
    const target = s.center.clone(), pos = target.clone().addScaledVector(dir, dist);
    camera.near = dist / 50; camera.far = dist * 10; camera.updateProjectionMatrix();
    if (anim) camAnim = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: target, k: 0 };
    else { camera.position.copy(pos); controls.target.copy(target); controls.update(); }
    if (!keepDir) home = { pos, target };
  }
  function camStep(dt) {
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
    for (const k of ['beams', 'gasOut', 'gasIn', 'ir', 'heat', 'vortexF', 'clog', 'empty', 'dirty', 'lampOff']) if (k in s) S[k] = s[k];
  }
  function simFrame(dt) {
    for (const r of parts) {
      if (r.sim === 'diaphragm') {
        const g = r.meshes[0].geometry, pos = g.attributes.position, base = g.userData.base, R = g.userData.r;
        // мембрана прогибается поперёк своей плоскости: в плоскости YZ — по X (к камере «−»), в плоскости XZ — по Y (вверх)
        const ax = g.userData.axis === 'y' ? 1 : g.userData.axis === 'z' ? 2 : 0, u = ax === 0 ? 1 : 0, v = ax === 2 ? 1 : 2;
        for (let i = 0; i < pos.count; i++) {
          const a = base[i * 3 + u], b = base[i * 3 + v], q = 1 - (a * a + b * b) / (R * R);
          pos.array[i * 3 + ax] = base[i * 3 + ax] + defl * Math.min(6, R * 0.3) * Math.max(0, q);
        }
        pos.needsUpdate = true; g.computeVertexNormals();
      }
      if (r.sim === 'eqHandle' && r.spin) {
        const want = eqOpen ? Math.PI / 2 : 0;
        r.spin.rotation[r.spinAxis] += (want - r.spin.rotation[r.spinAxis]) * Math.min(1, dt * 8);
      }
      if (r.sim === 'plugH') r.group.visible = plugs.H;
      if (r.sim === 'plugL') r.group.visible = plugs.L;
    }
    if (flow) {
      const m4 = new THREE.Matrix4(), c = new THREE.Color(), v = 30 + 170 * Math.abs(flowSpeed), sgn = flowSpeed < 0 ? -1 : 1;
      flow.t += dt;
      flow.seeds.forEach((s, i) => {
        const a = flowAt(s, s.x);
        s.x += sgn * v * dt * s.j * (0.5 + 0.5 * a.v);   // в сужении быстрее (неразрывность)
        if (s.x > flow.len / 2) s.x -= flow.len; if (s.x < -flow.len / 2) s.x += flow.len;
        const n = flowAt(s, s.x);
        m4.makeTranslation(s.x, n.y, n.z); flow.m.setMatrixAt(i, m4);
        if (n.p < 0) c.copy(flow.liq); else c.copy(flow.lo).lerp(flow.hi, n.p);
        flow.m.setColorAt(i, c);
      });
      flow.m.instanceMatrix.needsUpdate = true; if (flow.m.instanceColor) flow.m.instanceColor.needsUpdate = true;
      flow.m.visible = Math.abs(flowSpeed) > 0.001 && !S.empty;
      if (vort) {
        const f = flow, sp = v * 0.9;
        vort.m.visible = flow.m.visible && S.vortexF > 0.01;
        vort.phase += dt * S.vortexF;
        while (vort.phase >= 0.5) { vort.phase -= 0.5; vort.side = -vort.side; vort.list.push({ x: f.xb + f.bar * 0.6, z: vort.side * f.bar * 0.45, a: 0, s: vort.side }); if (vort.list.length > 14) vort.list.shift(); }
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
    // ультразвук: импульс бежит по лучу от датчика к датчику и обратно; по потоку — быстрее, против — медленнее
    for (let i = 0; i < beams.length; i++) {
      const bm = beams[i]; if (!bm) continue;
      const st = S.beams[i] || { on: true, k: 0 };
      if (!bm.dot) {
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x7fe3ff, emissiveIntensity: 1.4 });
        mat.userData.base = { transparent: false, opacity: 1, emissive: mat.emissive.clone(), emissiveIntensity: 1.4 };
        bm.dot = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 8), mat); bm.dot.userData.noPick = true; root.add(bm.dot);
      }
      bm.dot.visible = !!st.on && !S.empty;
      if (!bm.dot.visible) continue;
      const along = bm.dir > 0 ? 1 + (st.k || 0) : 1 - (st.k || 0);    // k = v·cosφ / c, усилено для глаза
      bm.t += dt * 0.9 * along;
      if (bm.t >= 1) { bm.t = 0; bm.dir = -bm.dir; }
      const a = bm.dir > 0 ? bm.a : bm.b, b = bm.dir > 0 ? bm.b : bm.a;
      bm.dot.position.lerpVectors(a, b, bm.t).add(shiftOf(bm.rec));
      bm.dot.material.emissive.setHex(bm.dir > 0 ? 0x7fe3ff : 0xffd27f);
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

  /* ---------- выбор детали касанием ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
    const rc = canvas.getBoundingClientRect();
    ndc.set((e.clientX - rc.left) / rc.width * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const clipped = h => { const u = h.object.userData; if ((cut || u.cutaway) && h.point.z > cutPlane.constant) return true; return !cut && u.win > 0 && h.point.z > 0.5 && Math.abs(h.point.x) < u.win && (u.winTop === null || u.winTop === undefined || h.point.y < u.winTop); };
    const hits = ray.intersectObjects(root.children, true).filter(h => h.object.isMesh && !h.object.userData.noPick && h.object.visible && !clipped(h) && !(xray && h.object.userData.shell));
    const pick = hits.length ? hits[0].object.userData.pick : null;
    select(pick); api.onPick && api.onPick(pick);
  });
  function select(id) { selected = id || null; }

  /* ---------- цикл ---------- */
  const clock = new THREE.Clock();
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }
  let running = true;
  function step(dt) {
    const t = clock.elapsedTime;
    resize();
    explodeT += (explodeTo - explodeT) * Math.min(1, dt * 6);
    if (Math.abs(explodeTo - explodeT) < 0.002) explodeT = explodeTo;
    const e = explodeT * explodeT * (3 - 2 * explodeT);
    for (const r of parts) r.group.position.copy(r.home).addScaledVector(r.ex, e);
    camStep(dt); simFrame(dt); tint(t); controls.update();
    renderer.render(scene, camera);
    placeLabels();
  }
  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);
    step(Math.min(0.05, clock.getDelta()));
  }
  document.addEventListener('visibilitychange', () => { const was = running; running = !document.hidden; if (running && !was) { clock.getDelta(); loop(); } });
  loop();

  Object.assign(api, {
    build,
    setExplode(on) { explodeTo = on ? 1 : 0; frame(explodeTo, true, true); },
    setCut(on) { cut = !!on; applyLook(); },
    setXray(on) { xray = !!on; applyLook(); },
    setLabels(on) { showLabels = !!on; },
    select, setSim,
    setFaultParts(ids) { faultParts = new Set(ids); },
    focus(ids) { focusSet = new Set(ids || []); },
    reset() { frame(explodeTo, true, false); },
    info(id) { return byPick.get(id) || null; },
    picks() { return [...byPick.values()].map(p => ({ id: p.id, name: p.name, doc: p.doc })); },
    // для проверки без анимации (Playwright): остановить цикл и шагать вручную; сколько деталей уходит в разнесённом виде
    pause(on) { running = !on; if (!on) { clock.getDelta(); loop(); } },
    tick(dt = 1 / 30, n = 1) { for (let i = 0; i < n; i++) step(dt); },
    explodeStats() { return { parts: parts.length, moving: parts.filter(r => r.ex.lengthSq() > 1).length }; }
  });
  Object.defineProperty(api, 'triangles', { get: () => renderer.info.render.triangles });
  return api;
}
