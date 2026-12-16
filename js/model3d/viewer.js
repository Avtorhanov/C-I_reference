/* 3D-просмотр прибора по шаблону формы (js/model3d/shablony/*.json).
 * Шаблон — данные: параметры с размерами, детали из простых тел (цилиндр, коробка, труба по точкам, мембрана,
 * гофрированная мембрана, болт, вентиль, диафрагма с отверстием), смещения для разнесённого вида. Деталь с «cutaway» всегда
 * показана с вырезом (передняя половина снята) — так видно сужение потока в диафрагме и отборы давления. Размеры в шаблоне — выражения
 * от параметров («B + 34», «Hf + Hm/2»). Код здесь общий для всех шаблонов; под прибор пишется только JSON.
 * С 16.12: деталь с «when» строится только при выполнении условия (варианты: первичный элемент, вид сенсора);
 * пластина с отверстиями (plate), призма (prism), шар (sphere), цилиндр по направлению (dir), болты по окружности (atAxes yz);
 * анимации: поток (через одно или несколько отверстий, вокруг осредняющей трубки, вихревая дорожка Кармана),
 * ультразвуковые импульсы по лучам (beam), газ снаружи и внутри сенсора (gas), ИК-луч (ray), нагрев элемента (glow).
 * Приёмы просмотра (разнесённый вид, разрез, рентген, подписи) — по мотивам machine-skill (MIT, AirsupHQ),
 * код свой. three.js r170 лежит в js/vendor/three — без сети. */
import * as THREE from '../vendor/three/three.module.min.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';

const MATS = {
  steel:    { color: 0xa9b4c2, metalness: 0.55, roughness: 0.38 },
  steelHi:  { color: 0xd8e0ea, metalness: 0.7,  roughness: 0.25 },
  pipe:     { color: 0x6f7c8c, metalness: 0.45, roughness: 0.5 },
  paint:    { color: 0x3d6fa8, metalness: 0.2,  roughness: 0.45 },
  handle:   { color: 0x2b3440, metalness: 0.3,  roughness: 0.5 },
  handleEq: { color: 0xd9a33a, metalness: 0.3,  roughness: 0.45 },
  black:    { color: 0x1d232b, metalness: 0.1,  roughness: 0.7 },
  plastic:  { color: 0x2f3946, metalness: 0.05, roughness: 0.65 },
  brass:    { color: 0xc9a24a, metalness: 0.8,  roughness: 0.3 },
  pcb:      { color: 0x1f6b45, metalness: 0.1,  roughness: 0.6 },
  lcd:      { color: 0xffffff, metalness: 0,    roughness: 0.9 },
  label:    { color: 0xe9eef5, metalness: 0.1,  roughness: 0.6 },
  glass:    { color: 0x9fc6ff, metalness: 0,    roughness: 0.05, transparent: true, opacity: 0.22 },
  cell:     { color: 0xe7e2d6, metalness: 0.1,  roughness: 0.5 },
  oil:      { color: 0xf0a24a, metalness: 0,    roughness: 0.4, emissive: 0x4a2a05 },
  gasH:     { color: 0xff8a5c, metalness: 0,    roughness: 0.6, emissive: 0x3a1206 },
  gasL:     { color: 0x5ca8ff, metalness: 0,    roughness: 0.6, emissive: 0x061a3a },
  plug:     { color: 0x4a3524, metalness: 0,    roughness: 0.95 },
  beam:     { color: 0x7fe3ff, metalness: 0,    roughness: 0.3, emissive: 0x2a8fb0, transparent: true, opacity: 0.55 },
  ir:       { color: 0xff6a3d, metalness: 0,    roughness: 0.3, emissive: 0xb0301a, transparent: true, opacity: 0.6 },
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
  let parts = [];        // { id, pick, group, home, ex, sim, shell, meshes, center }
  let byPick = new Map(); // pick → { name, info, search, label, items: [] }
  let explodeT = 0, explodeTo = 0, cut = false, xray = false, showLabels = false;
  let selected = null, faultParts = new Set(), focusSet = new Set();
  let lcdCanvas = null, lcdTex = null, lcdText = '';
  let flow = null, flowSpeed = 0, defl = 0, eqOpen = false, plugs = { H: false, L: false };
  let beams = [], gas = null, rays = [], vort = null;
  const S = { beams: [], gasOut: 0, gasIn: 0, ir: 1, heat: 0, vortexF: 0, clog: 0 };   // состояние анимаций от стенда
  let home = null;
  const api = { onPick: null };

  /* ---------- сборка из шаблона ---------- */
  function scopeOf(tpl, values) {
    const sc = {};
    for (const p of tpl.params) if (!p.text) sc[p.id] = Number(values[p.id] ?? p.def);
    sc.Math = Math;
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

  function material(name) {
    const m = new THREE.MeshStandardMaterial(Object.assign({}, MATS[name] || MATS.steel));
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
  function meshesFor(p, sc) {
    const out = [];
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, material(mat)); out.push(m); return m; };
    switch (p.kind) {
      case 'cyl': {   // open: без торцов (корпус, в который заглядывают через окно); dir — ось по направлению
        const r = ev(p.r, sc), h = ev(p.h, sc), r2 = p.r2 !== undefined ? ev(p.r2, sc) : r;
        const g = new THREE.CylinderGeometry(r2, r, h, r > 30 ? 56 : 32, 1, !!p.open);
        if (p.dir) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec(p.dir, sc).normalize()));
        else orient(g, p.axis);
        const m = add(g, p.mat);
        if (p.open) m.userData.double = true; break;
      }
      case 'sphere': add(new THREE.SphereGeometry(ev(p.r, sc), 20, 14), p.mat); break;
      case 'plate': {   // пластина с отверстиями: n отверстий радиуса rh на окружности rc (n = 1, rc = 0 — одно по центру)
        const R = ev(p.r, sc), h = ev(p.h, sc), n = Math.round(ev(p.holes.n, sc)), rc = ev(p.holes.rc, sc), rh = ev(p.holes.rh, sc), rot = ev(p.holes.rot || 0, sc);
        const shape = new THREE.Shape(); shape.absarc(0, 0, R, 0, Math.PI * 2, false);
        for (let i = 0; i < n; i++) { const a = rot + i * Math.PI * 2 / n, hp = new THREE.Path(); hp.absarc(rc * Math.cos(a), rc * Math.sin(a), rh, 0, Math.PI * 2, true); shape.holes.push(hp); }
        const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 40 }); g.translate(0, 0, -h / 2);
        if (p.axis === 'x') g.rotateY(Math.PI / 2); else if (p.axis === 'y') g.rotateX(Math.PI / 2);
        add(g, p.mat); break;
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
        g.userData.base = g.attributes.position.array.slice(); g.userData.r = ev(p.r, sc);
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

  function build(tpl, values) {
    clear();
    const sc = scopeOf(tpl, values || {});
    const named = new Map();
    for (const p of tpl.parts) if (p.name) named.set(p.group || p.id, p);
    for (const p of tpl.parts) {
      if (p.when !== undefined && !ev(p.when, sc)) continue;
      const pick = p.group || p.id;
      const meta = named.get(pick) || p;
      const base = vec(p.pos || [0, 0, 0], sc);
      const offs = (p.at || [[0, 0]]).map(o => { const a = ev(o[0], sc), b = ev(o[1], sc); return (p.atAxes === 'xy') ? new THREE.Vector3(a, b, 0) : (p.atAxes === 'yz') ? new THREE.Vector3(0, a, b) : new THREE.Vector3(a, 0, b); });
      offs.forEach((o, i) => {
        const g = new THREE.Group();
        const ms = meshesFor(p, sc);
        ms.forEach(m => { m.userData.pick = pick; m.userData.shell = !!p.shell; g.add(m); });
        if (ms.spin) { ms.spin.children.forEach(m => { m.userData.pick = pick; ms.push(m); }); g.add(ms.spin); }
        const hp = base.clone().add(o);
        if (p.kind === 'tube') hp.set(0, 0, 0);
        g.position.copy(hp);
        const ex = new THREE.Vector3(...(p.explode || meta.explode || [0, 0, 0]));
        if (p.radial) { const d = new THREE.Vector3(o.x, 0, o.z).normalize().multiplyScalar(p.radial); ex.add(d); }
        root.add(g);
        const box = new THREE.Box3().setFromObject(g); const c = box.getCenter(new THREE.Vector3()).sub(g.position);
        ms.forEach(m => { m.userData.cutaway = !!p.cutaway; });
        const rec = { id: p.id + (offs.length > 1 ? '_' + i : ''), pick, group: g, home: hp, ex, sim: p.sim, shell: !!p.shell, cutaway: !!p.cutaway, meshes: ms, center: c, spin: ms.spin, spinAxis: ms.spinAxis };
        parts.push(rec);
        if (!byPick.has(pick)) byPick.set(pick, { id: pick, name: meta.name || pick, info: meta.info || '', search: meta.search || '', label: !!meta.label, items: [] });
        byPick.get(pick).items.push(rec);
        if (p.sim === 'flow') makeFlow(g, ev(p.ri || p.r, sc), ev(p.h, sc), p.flow || {}, sc);
        if (p.sim === 'beam' && p.kind === 'tube') beams[ev(p.beam || 0, sc)] = { rec, a: vec(p.path[0], sc), b: vec(p.path[p.path.length - 1], sc), t: Math.random(), dir: 1 };
        if (p.sim === 'ray' && p.kind === 'tube') rays.push({ rec, pts: p.path.map(a => vec(a, sc)), t: 0 });
        if (p.cloud) makeGas(p.cloud, sc);
        if (p.sim === 'plugH' || p.sim === 'plugL') g.visible = false;
      });
    }
    makeLabels();
    applyLook(); drawLcd(lcdText || '');
    if (!home) { resize(); frame(0); }
  }
  function clear() {
    for (const r of parts) r.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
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
      cell: holes.length > 1 ? r * 0.55 : r * 0.86, hi: new THREE.Color(MATS.gasH.color), lo: new THREE.Color(MATS.gasL.color), liq: new THREE.Color(0x8fd0ff), t: 0 };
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
  // газ: частицы снаружи под насадкой и внутри камеры сенсора; число видимых — по концентрации
  function makeGas(c, sc) {
    const n = 120, geo = new THREE.SphereGeometry(1.6, 6, 5);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffc35a, emissive: 0x6a4200, roughness: 0.5 });
    mat.userData.base = { transparent: false, opacity: 1, emissive: mat.emissive.clone(), emissiveIntensity: 1 };
    const m = new THREE.InstancedMesh(geo, mat, n); m.userData.noPick = true; m.frustumCulled = false; root.add(m);
    const box = { r: ev(c.r, sc), out: [ev(c.yOut0, sc), ev(c.yOut1, sc)], in: [ev(c.yIn0, sc), ev(c.yIn1, sc)], rIn: ev(c.rIn || c.r, sc), x: ev(c.x || 0, sc), z: ev(c.z || 0, sc) };
    const pts = []; for (let i = 0; i < n; i++) pts.push({ inside: i % 2 === 1, p: new THREE.Vector3(), v: new THREE.Vector3(), rank: Math.floor(i / 2) });
    pts.forEach(q => respawn(q, box));
    gas = { m, pts, box, n };
  }
  function respawn(q, b) {
    const [y0, y1] = q.inside ? b.in : b.out, rr = (q.inside ? b.rIn : b.r) * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
    q.p.set(b.x + Math.cos(a) * rr, y0 + Math.random() * (y1 - y0), b.z + Math.sin(a) * rr);
  }
  /* ---------- подписи ---------- */
  function makeLabels() {
    if (!labels) return;
    labels.innerHTML = '';
    for (const p of byPick.values()) {
      if (!p.label) continue;
      const d = document.createElement('button'); d.type = 'button'; d.className = 'lbl3d'; d.textContent = p.name; d.dataset.pick = p.id;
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
    for (const r of parts) r.group.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material, b = m.userData.base;
      m.clippingPlanes = cut || r.cutaway ? [cutPlane] : null;
      m.side = cut || r.cutaway || o.userData.double || o.geometry.type === 'RingGeometry' || o.geometry.type === 'LatheGeometry' ? THREE.DoubleSide : THREE.FrontSide;
      const ghost = xray && r.shell;
      m.transparent = ghost || b.transparent; m.opacity = ghost ? 0.14 : b.opacity; m.depthWrite = !ghost && !b.transparent;
      m.needsUpdate = true;
    });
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
  function drawLcd(t) {
    if (!lcdCanvas) return;
    const c = lcdCanvas.getContext('2d'), [a, b] = String(t).split('\n');
    c.fillStyle = '#c7d8b6'; c.fillRect(0, 0, 256, 150);
    c.fillStyle = '#1b2a17'; c.textAlign = 'center';
    c.font = '700 54px ui-monospace, Menlo, monospace'; c.fillText(a || '', 128, 78);
    c.font = '600 26px ui-monospace, Menlo, monospace'; c.fillText(b || '', 128, 122);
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
        // мембрана в плоскости YZ: прогиб по X в сторону камеры «−» (вправо) при положительном перепаде
        for (let i = 0; i < pos.count; i++) {
          const y = base[i * 3 + 1], z = base[i * 3 + 2], q = 1 - (y * y + z * z) / (R * R);
          pos.array[i * 3] = base[i * 3] + defl * 6 * Math.max(0, q);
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
      bm.dot.position.lerpVectors(a, b, bm.t);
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
      ry.dot.position.copy(ry.curve.getPointAt(ry.t));
      const I = Math.max(0, Math.min(1, S.ir)) * (1 - 0.6 * ry.t * (1 - S.ir)), dirty = S.dirty ? 0.45 : 1;
      ry.dot.material.emissiveIntensity = 0.3 + 1.4 * I * dirty;
      for (const o of ry.rec.meshes) { o.material.opacity = 0.15 + 0.5 * S.ir * dirty; }
    }
    // нагрев чувствительного элемента (пеллистор): светится сильнее при каталитическом сгорании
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
      const m4 = new THREE.Matrix4(), b = gas.box, half = gas.n / 2;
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
        m4.makeTranslation(q.p.x, q.p.y, q.p.z); gas.m.setMatrixAt(i, m4);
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
    const hits = ray.intersectObjects(root.children, true).filter(h => h.object.isMesh && !h.object.userData.noPick && h.object.visible
      && !((cut || h.object.userData.cutaway) && h.point.z > cutPlane.constant) && !(xray && h.object.userData.shell));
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
  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    resize();
    explodeT += (explodeTo - explodeT) * Math.min(1, dt * 6);
    const e = explodeT * explodeT * (3 - 2 * explodeT);
    for (const r of parts) r.group.position.copy(r.home).addScaledVector(r.ex, e);
    camStep(dt); simFrame(dt); tint(t); controls.update();
    renderer.render(scene, camera);
    placeLabels();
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
    info(id) { return byPick.get(id) || null; }
  });
  Object.defineProperty(api, 'triangles', { get: () => renderer.info.render.triangles });
  return api;
}
