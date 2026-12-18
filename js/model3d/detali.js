/* Библиотека деталей 3D (js/model3d/detali/): деталь делается один раз — с внутренним устройством, — прибор собирается
 * из деталей по точкам стыковки (портам), параметры из документа подставляются в детали.
 *
 * Деталь — два файла:
 *  - <id>.json — описание: название, категория, параметры (единицы, по умолчанию, источник), порты, части с названиями
 *    (для подписей, касаний и docKey), материалы, подвижные части (moves), какие части внутренние;
 *  - <gen>.js — генератор геометрии по параметрам: export default (P, K) => ({ часть: [геометрия | { geo, mat }] }).
 *    gen по умолчанию = id; у 3- и 5-вентильного блока один генератор.
 * Реестр — detali/index.json. Код здесь без DOM: работает в браузере и в node (tests/model3d.mjs).
 *
 * Шаблон прибора (shablony/*.json) с полем «assembly» перечисляет экземпляры деталей:
 *   { id, detail, when?, params: { параметр детали: выражение шаблона }, as: { часть: деталь шаблона (pick) },
 *     pos?, rot? — свободная деталь; dock: { port, to: "экземпляр.порт", roll? } — по порту;
 *     between: ["экз.порт", "экз.порт"], via: [[x, y, z]…] — соединительная деталь (импульсная трубка);
 *     explode?, sim?: { move: имя расчёта }, mats?: { часть: материал }, flow?: настройка потока }.
 * Старый формат шаблона (parts из примитивов) работает как раньше; parts и assembly можно смешивать.
 * Порт: { id, pos, axis — наружу из детали, up?, r — радиус касания, insert? — на сколько деталь входит в ответную
 * (резьба), gap? — ширина зазора под деталь-вкладыш, type: { kind: flange|thread|tube|face|probe, spec } }.
 * Стыковка: ось порта детали встаёт навстречу оси порта ответной детали, точки совпадают; up выравнивает поворот. */
import * as THREE from '../vendor/three/three.module.min.js';
import { mergeGeometries } from '../vendor/three/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '../vendor/three/jsm/geometries/RoundedBoxGeometry.js';

/* ---------- таблица фланцев ----------
 * EN 1092-1 PN6, тип 01 (плоский приварной) — из BOLTS, data/flanges.blt, класс plateflange (автор Fabrizio Pollastri,
 * лицензия MIT; в BOLTS источник — zetamec.com). Столбцы: d1 — отверстие под трубу, k — окружность болтов, D — наружный,
 * b — толщина, d2 — отверстие под болт, bn — число болтов. Другие PN и ГОСТ 33259 / ASME B16.5 — источника нет. */
export const EN1092_PN6_T01 = {
  src: 'EN 1092-1 PN6 тип 01 — таблица BOLTS (flanges.blt, Fabrizio Pollastri, MIT)',
  rows: [
    ['DN15', 22.0, 55, 80, 12, 11, 4], ['DN20', 27.5, 65, 90, 14, 11, 4], ['DN25', 34.5, 75, 100, 14, 11, 4],
    ['DN32', 43.5, 90, 120, 16, 14, 4], ['DN40', 49.5, 100, 130, 16, 14, 4], ['DN50', 61.5, 110, 140, 16, 14, 4],
    ['DN65', 77.5, 130, 160, 16, 14, 4], ['DN80', 90.5, 150, 190, 18, 18, 4], ['DN100', 116.0, 170, 210, 18, 18, 4],
    ['DN125', 141.5, 200, 240, 20, 18, 8], ['DN150', 170.5, 225, 265, 20, 18, 8], ['DN200', 221.5, 280, 320, 22, 18, 8],
    ['DN250', 276.5, 335, 375, 24, 18, 12], ['DN300', 327.5, 395, 440, 24, 22, 12], ['DN350', 359.5, 445, 490, 26, 22, 12],
    ['DN400', 411.0, 495, 540, 28, 22, 16]
  ]
};
// строка таблицы для трубы наружным диаметром Dp: первая, у которой отверстие d1 больше Dp
export function en1092(Dp) {
  const r = EN1092_PN6_T01.rows.find(x => x[1] > Dp) || EN1092_PN6_T01.rows[EN1092_PN6_T01.rows.length - 1];
  return { dn: r[0], d1: r[1], k: r[2], D: r[3], b: r[4], d2: r[5], bn: r[6], src: EN1092_PN6_T01.src + ', ' + r[0] };
}
/* Резьбы по обозначению: наружный диаметр и шаг — ISO 261 (M20×1,5), ASME B1.20.1 (1/2–14 NPT: 0,840 дюйма, 14 ниток
 * на дюйм), ISO 228 (G1/2: 20,955 мм, 14 ниток). Это значения самого обозначения, не размеры прибора. */
export const THREADS = {
  'M20x1.5': { d: 20, p: 1.5, name: 'M20×1,5', src: 'ISO 261: M20×1,5' },
  'NPT1/2': { d: 21.34, p: 25.4 / 14, name: '1/2–14 NPT', src: 'ASME B1.20.1: 1/2–14 NPT' },
  'G1/2': { d: 20.955, p: 25.4 / 14, name: 'G1/2', src: 'ISO 228-1: G1/2' },
  'NPT1/4': { d: 13.72, p: 25.4 / 18, name: '1/4–18 NPT', src: 'ASME B1.20.1: 1/4–18 NPT' }
};
// какая резьба названа в тексте («1/2–14 NPT», «M20x1,5», «G½»)
export function threadOf(text, def = 'M20x1.5') {
  const t = String(text || '').replace(/\s+/g, '').toLowerCase();
  if (/1\/2.{0,3}npt|½.{0,3}npt/.test(t)) return 'NPT1/2';
  if (/1\/4.{0,3}npt/.test(t)) return 'NPT1/4';
  if (/m20/.test(t)) return 'M20x1.5';
  if (/g1\/2|g½/.test(t)) return 'G1/2';
  return def;
}

/* ---------- выражения ---------- */
export function ev(x, sc) {
  if (typeof x === 'number') return x;
  if (typeof x === 'boolean') return x ? 1 : 0;
  const keys = Object.keys(sc);
  // выражения — только из своих шаблонов и деталей в репозитории
  return Number(new Function(...keys, `return (${x});`)(...keys.map(k => sc[k])));
}
function evRaw(x, sc) {
  if (typeof x !== 'string') return x;
  const keys = Object.keys(sc);
  return new Function(...keys, `return (${x});`)(...keys.map(k => sc[k]));
}
export const HELPERS = { Math, PI: Math.PI, en1092, threadOf, THREADS };
// переменные шаблона: числовые параметры, T — текстовые, затем vars шаблона (как в viewer.js)
export function templateScope(tpl, values = {}, extra = {}) {
  const sc = Object.assign({}, HELPERS, extra), T = {};
  for (const p of tpl.params || []) if (!p.text) sc[p.id] = Number(values[p.id] ?? p.def); else T[p.id] = String(values[p.id] ?? p.def ?? '');
  sc.T = T;
  for (const [k, e] of Object.entries(tpl.vars || {})) sc[k] = ev(e, sc);
  return sc;
}
const vec = (a, sc) => new THREE.Vector3(ev(a[0], sc), ev(a[1], sc), ev(a[2], sc));

/* ---------- загрузка ---------- */
const BASE = new URL('./detali/', import.meta.url);
const cache = new Map();
const defaultIO = {
  json: async name => (await fetch(new URL(name, BASE))).json(),
  module: async name => import(new URL(name, BASE).href)
};
export function detailIds(tpl) { return [...new Set((tpl.assembly || []).map(a => a.detail))]; }
// lib: id → { spec, gen }; io — для node: { json(name), module(name) }
export async function loadLib(tpl, io = defaultIO) {
  const lib = {};
  for (const id of detailIds(tpl)) {
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error('имя детали: ' + id);
    if (!cache.has(id)) cache.set(id, (async () => {
      const spec = await io.json(id + '.json');
      const mod = await io.module((spec.gen || id) + '.js');
      return { spec, gen: mod.default };
    })());
    lib[id] = await cache.get(id);
  }
  return lib;
}

/* ---------- сборка по портам ---------- */
// значения параметров детали: по умолчанию ← из шаблона (params экземпляра); vars детали — от них
export function detailScope(spec, given) {
  const P = Object.assign({}, HELPERS);
  for (const p of spec.params || []) P[p.id] = p.text ? String(p.def ?? '') : Number(p.def);
  for (const [k, v] of Object.entries(given || {})) if (v !== undefined && v !== null && !(typeof v === 'number' && isNaN(v))) P[k] = v;
  for (const [k, e] of Object.entries(spec.vars || {})) P[k] = evRaw(e, P);
  return P;
}
function evalPort(pt, P, M) {
  const p = vec(pt.pos, P), n = vec(pt.axis, P).normalize(), up = pt.up ? vec(pt.up, P).normalize() : null;
  const out = { id: pt.id, local: { p: p.clone(), n: n.clone(), up: up && up.clone() }, r: pt.r !== undefined ? ev(pt.r, P) : 5,
    insert: pt.insert !== undefined ? ev(pt.insert, P) : 0, gap: pt.gap !== undefined ? ev(pt.gap, P) : 0,
    type: Object.assign({}, pt.type || {}, pt.type && pt.type.spec !== undefined ? { spec: String(evRaw(pt.type.spec, P)) } : {},
      pt.type && pt.type.kind && !/^[a-z]+$/.test(pt.type.kind) ? { kind: String(evRaw(pt.type.kind, P)) } : {}) };
  out.p = p.applyMatrix4(M); out.n = n.transformDirection(M); out.up = up ? up.transformDirection(M) : null;
  return out;
}
// поворот, который ставит ось nb детали навстречу оси na ответной (nb → −na), и выравнивает up
function dockQuat(nb, upb, na, upa, roll) {
  const q = new THREE.Quaternion().setFromUnitVectors(nb.clone().normalize(), na.clone().negate().normalize());
  if (upb && upa) {
    const a = upa.clone().projectOnPlane(na).normalize(), b = upb.clone().applyQuaternion(q).projectOnPlane(na).normalize();
    if (a.lengthSq() > 0.5 && b.lengthSq() > 0.5) {
      const ang = Math.atan2(new THREE.Vector3().crossVectors(b, a).dot(na), b.dot(a));
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(na, ang));
    }
  }
  if (roll) q.premultiply(new THREE.Quaternion().setFromAxisAngle(na, roll * Math.PI / 180));
  return q;
}
/* resolve(tpl, sc, lib) → экземпляры с положением в мире, параметрами детали и портами.
 * sc — переменные шаблона (параметры и vars), T — текстовые параметры шаблона. */
export function resolve(tpl, sc, lib) {
  const S = Object.assign({}, HELPERS, sc);
  const out = [], byId = new Map();
  for (const a of tpl.assembly || []) {
    if (a.when !== undefined && !ev(a.when, S)) continue;
    const d = lib[a.detail]; if (!d) throw new Error('нет детали ' + a.detail);
    const given = {}; for (const [k, e] of Object.entries(a.params || {})) given[k] = evRaw(e, S);
    const inst = { id: a.id, def: a, detail: a.detail, spec: d.spec, gen: d.gen, given };
    let M = new THREE.Matrix4();
    if (a.between) {
      const [pa, pb] = a.between.map(s => portOf(byId, s));
      const via = (a.via || []).map(v => vec(v, S));
      inst.path = { a: pa, b: pb, via };
      given.path = [pa.p.clone(), pa.p.clone().addScaledVector(pa.n, ev(a.out ?? 12, S))]
        .concat(via, [pb.p.clone().addScaledVector(pb.n, ev(a.out ?? 12, S)), pb.p.clone()]);
    }
    inst.P = detailScope(d.spec, given);
    const ports = d.spec.ports || [];
    if (a.dock) {
      const to = portOf(byId, a.dock.to), own = ports.find(p => p.id === a.dock.port);
      if (!own) throw new Error(`${a.id}: нет порта ${a.dock.port} у детали ${a.detail}`);
      const lp = evalPort(own, inst.P, new THREE.Matrix4());
      const q = dockQuat(lp.local.n, lp.local.up, to.n, to.up, a.dock.roll ? ev(a.dock.roll, S) : 0);
      const pos = to.p.clone().sub(lp.local.p.clone().applyQuaternion(q));
      M.compose(pos, q, new THREE.Vector3(1, 1, 1));
      inst.dockedTo = { own: a.dock.port, to: a.dock.to };
    } else if (!a.between) {
      const pos = a.pos ? vec(a.pos, S) : new THREE.Vector3();
      const e = a.rot ? new THREE.Euler(...a.rot.map(x => ev(x, S) * Math.PI / 180)) : new THREE.Euler();
      M.compose(pos, new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1));
    }
    inst.M = M;
    inst.ports = {}; for (const pt of ports) inst.ports[pt.id] = evalPort(pt, inst.P, M);
    if (inst.path) { inst.ports.a = Object.assign({}, inst.path.a, { id: 'a' }); inst.ports.b = Object.assign({}, inst.path.b, { id: 'b' }); }
    inst.explode = a.explode ? vec(a.explode, S) : new THREE.Vector3();
    out.push(inst); byId.set(a.id, inst);
  }
  return out;
}
function portOf(byId, s) {
  const [iid, pid] = String(s).split('.');
  const inst = byId.get(iid);
  if (!inst) throw new Error('нет экземпляра ' + iid + ' (стыковка «' + s + '»; ответная деталь должна стоять в assembly раньше)');
  const p = inst.ports[pid]; if (!p) throw new Error(`нет порта ${pid} у ${iid}`);
  return p;
}
// деталь шаблона (pick) для части экземпляра
export function pickOf(a, partId) { return (a.as && (a.as[partId] ?? a.as['*'])) || `${a.id}.${partId}`; }

/* описания деталей шаблона (pick → название, docKey, справка) — для подписей по рисункам, проверок и вкладки «Деталь».
 * Порядок: части старого формата (tpl.parts), затем части экземпляров. Переопределение — tpl.meta[pick]. */
export function partsMeta(tpl, lib) {
  const out = [], seen = new Map();
  const put = (pick, m) => {
    if (seen.has(pick)) { const x = seen.get(pick); for (const k of ['name', 'docKey', 'info', 'search']) if (!x[k] && m[k]) x[k] = m[k]; x.label = x.label || !!m.label; return; }
    const x = { id: pick, name: m.name || pick, docKey: m.docKey || '', info: m.info || '', search: m.search || '', label: !!m.label };
    seen.set(pick, x); out.push(x);
  };
  for (const p of tpl.parts || []) put(p.group || p.id, p);
  for (const a of tpl.assembly || []) {
    const d = lib && lib[a.detail]; if (!d) continue;
    for (const part of d.spec.parts || []) {
      const pick = pickOf(a, part.id), ov = (tpl.meta || {})[pick] || {};
      put(pick, Object.assign({}, part, ov));
    }
  }
  // переопределения шаблона главнее описаний деталей
  for (const [pick, ov] of Object.entries(tpl.meta || {})) if (seen.has(pick)) Object.assign(seen.get(pick), ov);
  return out;
}
export const allPicks = (tpl, lib) => new Set(partsMeta(tpl, lib).map(x => x.id));

/* ---------- инструменты генераторов ---------- */
function toY(g, axis) {   // геометрия «вдоль y» → вдоль axis
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  else if (axis === 'z') g.rotateX(Math.PI / 2);
  else if (axis === '-x') g.rotateZ(Math.PI / 2);
  else if (axis === '-z') g.rotateX(-Math.PI / 2);
  else if (axis === '-y') g.rotateX(Math.PI);
  return g;
}
const V2 = (a, b) => new THREE.Vector2(a, b);
export const K = {
  THREE,
  // тело вращения по профилю [[радиус, высота]…] вокруг оси axis (y по умолчанию)
  lathe(profile, { seg = 48, axis = 'y' } = {}) { return toY(new THREE.LatheGeometry(profile.map(([r, y]) => V2(Math.max(0, r), y)), seg), axis); },
  // цилиндр от y0 до y1 вдоль оси
  cyl(r, y0, y1, { seg = 32, axis = 'y', r2, open = false } = {}) {
    const g = new THREE.CylinderGeometry(r2 ?? r, r, Math.abs(y1 - y0), seg, 1, open); g.translate(0, (y0 + y1) / 2, 0); return toY(g, axis);
  },
  // шестигранник «под ключ» af с фаской, от y0 до y1
  hex(af, y0, y1, { axis = 'y', ch } = {}) {
    const R = af / Math.sqrt(3), s = new THREE.Shape();
    for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; i ? s.lineTo(R * Math.cos(a), R * Math.sin(a)) : s.moveTo(R * Math.cos(a), R * Math.sin(a)); }
    const h = Math.abs(y1 - y0), b = Math.min(ch ?? af * 0.06, h / 4);
    const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1, curveSegments: 1 });
    g.translate(0, 0, b); g.rotateX(-Math.PI / 2); g.translate(0, Math.min(y0, y1), 0); g.computeVertexNormals();
    return toY(g, axis);
  },
  // резьба кольцами (без винтовой линии): наружный радиус r, шаг p, от y0 до y1
  thread(r, p, y0, y1, { axis = 'y', seg = 32, inner = 0 } = {}) {
    const h = p * 0.54, pr = [[inner, y0], [r - h, y0]];
    for (let y = y0; y < y1 - 1e-6; y += p) { pr.push([r, Math.min(y1, y + p * 0.45)]); pr.push([r - h, Math.min(y1, y + p)]); }
    pr.push([inner, y1]);
    return K.lathe(pr, { seg, axis });
  },
  // коробка со скруглёнными рёбрами (центр в 0)
  rbox(w, h, d, r = 2, seg = 2) { return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01)); },
  box(w, h, d) { return new THREE.BoxGeometry(w, h, d); },
  // плоская форма (x, y) → в плоскости XZ как (x, −z), выдавленная вверх от y0 до y1, с фаской b
  slab(shape, y0, y1, { b = 0, curve = 24 } = {}) {
    const h = y1 - y0, bb = Math.min(b, h / 3);
    const g = new THREE.ExtrudeGeometry(shape, { depth: h - 2 * bb, bevelEnabled: bb > 0, bevelSize: bb, bevelThickness: bb, bevelSegments: 2, curveSegments: curve });
    g.translate(0, 0, bb); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);   // точка формы (x, y) → (x, −z)
    return g;
  },
  circle(r, x = 0, y = 0, cw = true) { const p = new THREE.Path(); p.absarc(x, y, r, 0, Math.PI * 2, cw); return p; },
  // прямоугольник со скруглёнными углами (для slab), центр в 0
  rrect(w, d, r) {
    const s = new THREE.Shape(), x = w / 2, y = d / 2; r = Math.min(r, x, y);
    s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
    s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s;
  },
  disc(r) { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI * 2, false); return s; },
  // труба по точкам со скруглёнными углами (радиус гиба bend)
  pipeAlong(points, r, { bend = 10, seg = 12, steps } = {}) {
    const path = new THREE.CurvePath(), P = points.map(p => p.clone());
    let prev = P[0];
    for (let i = 1; i < P.length; i++) {
      const cur = P[i];
      if (i < P.length - 1) {
        const nx = P[i + 1], d1 = cur.clone().sub(prev), d2 = nx.clone().sub(cur);
        const b = Math.min(bend, d1.length() / 2, d2.length() / 2);
        if (b > 0.5 && d1.clone().normalize().dot(d2.clone().normalize()) < 0.999) {
          const a = cur.clone().addScaledVector(d1.normalize(), -b), c = cur.clone().addScaledVector(d2.normalize(), b);
          if (a.distanceTo(prev) > 1e-3) path.add(new THREE.LineCurve3(prev, a));
          path.add(new THREE.QuadraticBezierCurve3(a, cur.clone(), c)); prev = c; continue;
        }
      }
      if (cur.distanceTo(prev) > 1e-3) path.add(new THREE.LineCurve3(prev, cur));
      prev = cur;
    }
    const len = path.getLength();
    return new THREE.TubeGeometry(path, steps || Math.max(16, Math.min(160, Math.round(len / 4))), r, seg, false);
  },
  // гофрированная мембрана радиуса R в плоскости XZ (нормаль y)
  corr(R, { rings = 3, amp = 0.7, seg = 40 } = {}) {
    const pts = []; for (let i = 0; i <= 40; i++) { const r = R * i / 40; pts.push(V2(r, amp * Math.sin(r / R * Math.PI * (rings + 0.5)) * (1 - (r / R) ** 4))); }
    const g = new THREE.LatheGeometry(pts, seg); g.userData.double = true; return g;
  },
  // плоская мембрана, которую прогибает расчёт (sim «diaphragm»): RingGeometry с исходными точками, нормаль по axis
  membrane(r, axis = 'y', at = [0, 0, 0]) {
    const g = new THREE.RingGeometry(0.01, r, 40, 10);
    if (axis === 'x') g.rotateY(Math.PI / 2); else if (axis === 'y') g.rotateX(-Math.PI / 2);
    g.translate(at[0], at[1], at[2]);
    g.userData.base = g.attributes.position.array.slice(); g.userData.c = at.slice(); g.userData.r = r; g.userData.axis = axis; g.userData.double = true;
    return g;
  },
  move(g, x, y, z) { g.translate(x, y, z); return g; },
  turn(g, axis, deg) { const a = deg * Math.PI / 180; if (axis === 'x') g.rotateX(a); else if (axis === 'y') g.rotateY(a); else g.rotateZ(a); return g; },
  // слить геометрии в одну (меньше вызовов отрисовки); индексы и лишние атрибуты снимаются
  merge(list) {
    const gs = list.filter(Boolean).map(g => {
      const n = g.index ? g.toNonIndexed() : g.clone();
      for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
      if (!n.attributes.normal) n.computeVertexNormals();
      if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
      n.morphAttributes = {}; return n;
    });
    if (gs.length === 1) return gs[0];
    const m = mergeGeometries(gs, false); gs.forEach(g => g.dispose()); return m;
  },
  // по кругу: n копий функции f(угол, i)
  around(n, f, a0 = 0) { const out = []; for (let i = 0; i < n; i++) out.push(f(a0 + i * Math.PI * 2 / n, i)); return out; }
};

/* геометрия экземпляра: { часть: [{ geo, mat }] } в осях детали */
export function geometryOf(inst) {
  const raw = inst.gen(inst.P, K) || {}, out = {};
  const mats = Object.assign({}, ...(inst.spec.parts || []).map(p => ({ [p.id]: p.mat })), inst.def.mats || {});
  for (const [part, list] of Object.entries(raw)) {
    const arr = (Array.isArray(list) ? list : [list]).filter(Boolean).map(x => x.isBufferGeometry ? { geo: x } : x);
    out[part] = arr.map(x => Object.assign({ mat: mats[part] || 'steel' }, x));
  }
  return out;
}
// число треугольников экземпляра (проверка бюджета без браузера)
export function trianglesOf(geo) { return geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3; }
