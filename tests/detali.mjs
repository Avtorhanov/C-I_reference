// Проверки библиотеки деталей 3D (js/model3d/detali/): вызываются из tests/model3d.mjs.
// Реестр и sw.js согласованы; порты стыкуются без зазоров и пересечений; параметры из документа доходят до деталей;
// подвижные части связаны с расчётом; старые модели открываются; бюджет треугольников.
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from '../js/vendor/three/three.module.min.js';
import { loadLib, resolve, geometryOf, templateScope, trianglesOf, partsMeta, allPicks, threadOf, en1092 } from '../js/model3d/detali.js';

const ROOT = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, ROOT), 'utf8');
// расчёты, которые понимает viewer.js (simFrame, makeFlow, setSim)
const SIMS = new Set(['diaphragm', 'eqHandle', 'plugH', 'plugL', 'flow', 'lcd', 'glow', 'beam', 'ray', 'txA', 'txB', 'vprobe', 'fluidH', 'fluidL', 'lampOn', 'ecGlow', 'detMeas', 'detRef']);
const TPL_DETALI = ['pdt-koplanarnyj', 'datchik-davleniya'];
// варианты исполнения: каждая сборка проверяется во всех
const VARIANTS = {
  'pdt-koplanarnyj': [{ pe: 0, nv: 3 }, { pe: 1, nv: 5 }, { pe: 2, nv: 3 }, { pe: 0, nv: 5, Dp: 57, beta: 0.4 }, { pe: 1, nv: 3, Dp: 219, Dh: 120, Lh: 120 }],
  'datchik-davleniya': [{ conn: 0, hous: 0, ind: 1, ng: 2 }, { conn: 1, hous: 0, ind: 0, ng: 1 }, { conn: 2, hous: 1 }, { conn: 0, hous: 1, Dp: 219 }]
};

export async function run(ok, near, { M3, dev, tplOf, detIO }) {
  /* ---------- реестр, файлы, sw.js ---------- */
  const idx = JSON.parse(read('js/model3d/detali/index.json'));
  const files = readdirSync(new URL('js/model3d/detali/', ROOT)).filter(f => /\.(json|js)$/.test(f));
  const sw = read('sw.js');
  const want = new Set(['index.json']);
  for (const d of idx.detali) { want.add(d.id + '.json'); want.add(d.gen + '.js'); }
  ok('детали: у каждой записи реестра есть описание и генератор', idx.detali.every(d => files.includes(d.id + '.json') && files.includes(d.gen + '.js')), idx.detali.filter(d => !files.includes(d.id + '.json') || !files.includes(d.gen + '.js')));
  ok('детали: в папке нет файлов вне реестра', files.every(f => want.has(f)), files.filter(f => !want.has(f)));
  const swMiss = [...want].filter(f => !sw.includes(`'js/model3d/detali/${f}'`))
    .concat(['js/model3d/detali.js', 'js/vendor/three/jsm/environments/RoomEnvironment.js', 'js/vendor/three/jsm/postprocessing/OutlinePass.js'].filter(f => !sw.includes(`'${f}'`)));
  ok('детали: реестр и sw.js согласованы (все файлы в кэше приложения)', !swMiss.length, swMiss);
  ok('детали: у каждой детали лицензия/источник в LICENSES.md', idx.detali.every(d => read('js/model3d/detali/LICENSES.md').includes(d.id)));

  const specs = Object.fromEntries(idx.detali.map(d => [d.id, JSON.parse(read(`js/model3d/detali/${d.id}.json`))]));
  for (const [id, sp] of Object.entries(specs)) {
    const parts = new Set((sp.parts || []).map(p => p.id));
    const bad = [];
    for (const m of sp.moves || []) { if (!parts.has(m.part)) bad.push('move→' + m.part); if (m.sim && !SIMS.has(m.sim)) bad.push('sim ' + m.sim); if (!m.link) bad.push('нет link у ' + m.id); }
    for (const p of sp.internal || []) if (!parts.has(p)) bad.push('internal ' + p);
    for (const p of sp.params || []) if (!p.src) bad.push('нет источника у ' + p.id);
    for (const p of sp.parts || []) if (p.docKey) { try { new RegExp(p.docKey, 'iu'); } catch (e) { bad.push('docKey ' + p.id); } }
    if (!sp.src) bad.push('нет src');
    ok(`деталь ${id}: части, подвижные части, источники`, !bad.length, bad);
  }

  /* ---------- сборки шаблонов ---------- */
  for (const tid of TPL_DETALI) {
    const tpl = tplOf(tid), lib = await loadLib(tpl, detIO);
    // у части экземпляра с подвижной частью и расчётом — деталь шаблона, на которую ссылаются неисправности
    const simPicks = {};
    for (const a of tpl.assembly) for (const m of lib[a.detail].spec.moves || []) {
      const sim = (a.sim || {})[m.id] ?? m.sim; if (!sim) continue;
      const pick = (a.as && (a.as[m.part] ?? a.as['*'])) || `${a.id}.${m.part}`;
      (simPicks[sim] = simPicks[sim] || new Set()).add(pick);
    }
    for (const v of VARIANTS[tid]) {
      const vals = Object.assign({}, v);
      const sc = templateScope(tpl, vals, { k: 0 });
      let insts;
      try { insts = resolve(tpl, sc, lib); } catch (e) { ok(`${tid} ${JSON.stringify(v)}: сборка`, false, String(e)); continue; }
      const byId = new Map(insts.map(i => [i.id, i]));
      const geo = new Map(insts.map(i => [i.id, geometryOf(i)]));
      // лишние части генератора (не описаны в .json) — viewer их не покажет
      const extra = insts.flatMap(i => Object.keys(geo.get(i.id)).filter(k => !(i.spec.parts || []).some(p => p.id === k)).map(k => i.detail + '.' + k));
      ok(`${tid} ${JSON.stringify(v)}: генераторы дают только описанные части`, !extra.length, extra);
      // точки мира по экземпляру (без частей «насквозь» — болты, идущие в ответную деталь)
      const pts = inst => {
        const out = [], g = geo.get(inst.id), v3 = new THREE.Vector3();
        for (const part of inst.spec.parts || []) {
          if (part.cross || !g[part.id]) continue;
          for (const { geo: gg } of g[part.id]) { const a = gg.attributes.position; for (let i = 0; i < a.count; i++) out.push(v3.fromBufferAttribute(a, i).applyMatrix4(inst.M).clone()); }
        }
        return out;
      };
      const tol = 0.35, probs = [];
      const side = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), meshCache = new Map();
      const meshes = inst => {
        if (meshCache.has(inst.id)) return meshCache.get(inst.id);
        const out = [], g = geo.get(inst.id);
        for (const part of inst.spec.parts || []) if (!part.cross && g[part.id]) for (const { geo: gg, mat: mt } of g[part.id]) if (mt !== 'glass') { const m = new THREE.Mesh(gg, side); m.matrixAutoUpdate = false; m.matrix.copy(inst.M); m.matrixWorld.copy(inst.M); out.push(m); }
        meshCache.set(inst.id, out); return out;
      };
      for (const inst of insts) {
        if (!inst.dockedTo) continue;
        const [aid, apid] = inst.dockedTo.to.split('.'), A = byId.get(aid), pa = A.ports[apid], pb = inst.ports[inst.dockedTo.own];
        const name = `${inst.id}.${inst.dockedTo.own} → ${inst.dockedTo.to}`;
        if (pa.p.distanceTo(pb.p) > 1e-6 || pa.n.dot(pb.n) > -0.9999) { probs.push(name + ': точки или оси не совпали'); continue; }
        const kinds = [pa.type.kind, pb.type.kind];
        if (kinds.includes('probe')) continue;
        const n = pa.n, c = pa.p;
        const near = (P, r) => P.map(q => { const d = q.clone().sub(c), t = d.dot(n); return { t, rad: d.addScaledVector(n, -t).length() }; }).filter(o => o.rad < r * 0.999);
        if (kinds.includes('sandwich')) {
          const g = Math.max(pa.gap, pb.gap), r = pb.r;
          const B = near(pts(inst), r), A2 = near(pts(A), r);
          const bmin = Math.min(...B.map(o => o.t)), bmax = Math.max(...B.map(o => o.t));
          if (Math.abs(bmin + g / 2) > tol || Math.abs(bmax - g / 2) > tol) probs.push(`${name}: вкладыш ${bmin.toFixed(2)}…${bmax.toFixed(2)}, зазор ±${(g / 2).toFixed(2)}`);
          const inside = A2.filter(o => Math.abs(o.t) < g / 2 - tol);
          if (inside.length) probs.push(`${name}: ответная деталь заходит в зазор (${inside.length} точек)`);
          if (Math.abs(pa.gap - pb.gap) > 1e-6) probs.push(`${name}: зазор ${pa.gap} ≠ толщина ${pb.gap}`);
          continue;
        }
        // лучи вдоль оси порта по кругам касания: до ответной стороны каждой детали (плоские грани без вершин у оси тоже видны)
        // каждая сторона — по своему кругу касания (r порта)
        const far = 2000;
        const u = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize(), w = new THREE.Vector3().crossVectors(n, u);
        const raysOf = r => { const out = []; for (const k of [0, 0.35, 0.7, 0.95]) for (let j = 0; j < (k ? 8 : 1); j++) { const a = j * Math.PI / 4; out.push(c.clone().addScaledVector(u, k * r * Math.cos(a)).addScaledVector(w, k * r * Math.sin(a))); } return out; };
        const rc = new THREE.Raycaster(); rc.far = far * 2;
        const tA = raysOf(pa.r).map(s0 => { rc.set(s0.clone().addScaledVector(n, far), n.clone().negate()); const h = rc.intersectObjects(meshes(A), false)[0]; return h ? far - h.distance : null; }).filter(x => x !== null && x > -3 * pa.r - 20);
        const tB = raysOf(pb.r).map(s0 => { rc.set(s0.clone().addScaledVector(n, -far), n); const h = rc.intersectObjects(meshes(inst), false)[0]; return h ? h.distance - far : null; }).filter(x => x !== null && x < 3 * pb.r + 20);
        if (!tA.length || !tB.length) { probs.push(name + ': у порта нет геометрии'); continue; }
        const amax = Math.max(...tA), bmin = Math.min(...tB);
        if (amax > pa.insert + tol) probs.push(`${name}: пересечение — ${A.id} выступает на ${(amax - pa.insert).toFixed(2)} мм`);
        if (bmin < -pb.insert - tol) probs.push(`${name}: пересечение — ${inst.id} входит на ${(-bmin - pb.insert).toFixed(2)} мм`);
        if (amax < pa.insert - tol) probs.push(`${name}: зазор у ${A.id} ${(pa.insert - amax).toFixed(2)} мм`);
        if (bmin > -pb.insert + tol) probs.push(`${name}: зазор у ${inst.id} ${(bmin + pb.insert).toFixed(2)} мм`);
      }
      for (const inst of insts) if (inst.path) {
        const P = inst.given.path;
        if (P[0].distanceTo(inst.path.a.p) > 1e-6 || P[P.length - 1].distanceTo(inst.path.b.p) > 1e-6) probs.push(inst.id + ': концы трубки не в портах');
      }
      ok(`${tid} ${JSON.stringify(v)}: порты стыкуются без зазоров и пересечений`, !probs.length, probs);
      let tri = 0; for (const g of geo.values()) for (const l of Object.values(g)) for (const x of l) tri += trianglesOf(x.geo);
      ok(`${tid} ${JSON.stringify(v)}: сборка ≤ 150 тыс. треугольников`, tri <= 150000, Math.round(tri));
    }
    // подвижные части и расчёт: неисправности и стенд двигают то, что есть в сборке
    const need = tid === 'pdt-koplanarnyj' ? { diaphragm: 'cell', eqHandle: 'valve_eq', plugH: 'line_H', plugL: 'line_L', flow: 'pipe', lcd: 'lcd' } : { diaphragm: 'cell', plugH: 'line', flow: 'pipe', lcd: 'lcd' };
    const miss = Object.entries(need).filter(([s, p]) => !(simPicks[s] && simPicks[s].has(p))).map(([s, p]) => `${s}→${p}`);
    ok(`${tid}: подвижные части связаны с расчётом (прогиб, уравнительный, засоры, поток, индикатор)`, !miss.length, miss);
    const fx = { clog_H: tid === 'pdt-koplanarnyj' ? 'plugH' : 'plugH', clog_L: 'plugL', eq_open: 'eqHandle' };
    const fmiss = tpl.faults.filter(f => fx[f.id]).filter(f => !f.parts.some(p => simPicks[fx[f.id]] && simPicks[fx[f.id]].has(p))).map(f => f.id);
    ok(`${tid}: неисправности засора и уравнительного указывают на подвижную часть`, !fmiss.length, fmiss);
    // описания: у всех деталей шаблона есть название; подписи по рисункам — docKey из деталей
    const meta = partsMeta(tpl, lib);
    ok(`${tid}: у деталей шаблона есть названия и подписи`, meta.every(m => m.name && m.name !== m.id || /\./.test(m.id) === false) && meta.filter(m => m.label).length >= 8, meta.filter(m => !m.name).map(m => m.id));
  }

  /* ---------- параметры из документа доходят до деталей ---------- */
  {
    const tpl = tplOf('pdt-koplanarnyj'), lib = await loadLib(tpl, detIO);
    const vals = { Dh: 120, Lh: 110, A: 54, Dp: 159, beta: 0.5, elec: 'M20×1,5', conn: '1/2–14 NPT', maker: 'Rosemount', model: '3051CD', Hman: 50, nv: 5 };
    const insts = resolve(tpl, templateScope(tpl, vals, { k: 0 }), lib), I = id => insts.find(i => i.id === id);
    ok('документ → деталь: диаметр и длина корпуса', I('korpus').P.Dh === 120 && I('korpus').P.Lh === 110);
    ok('документ → деталь: резьба кабельного ввода M20×1,5 (резьба отверстия, ввод, заглушка)', threadOf(I('korpus').P.vvod) === 'M20x1.5' && I('vvod').P.T.name === 'M20×1,5' && I('zaglushka').P.T.name === 'M20×1,5');
    ok('документ → деталь: резьба входов фланца', I('flanec').P.conn === '1/2–14 NPT' && near(I('flanec').P.rp, 21.34 / 2, 0.01));
    ok('документ → деталь: изготовитель и модель на табличке', I('tablichka').P.text === 'Rosemount\n3051CD');
    ok('документ → деталь: β и труба у сужающего устройства, фланцы по таблице', near(I('pe').P.beta, 0.5) && near(I('pe').P.rb, I('pe').P.ri * 0.5) && I('truba').P.fl.dn === en1092(159).dn && I('truba').P.fl.dn === 'DN150');
    ok('документ → деталь: 5-вентильный блок по выбору', I('blok').detail === 'blok-5v' && I('blok').P.H === 50);
    ok('таблица фланцев EN 1092-1 PN6 (BOLTS): DN100 — D 210, k 170, 4 отв. 18', (f => f.D === 210 && f.k === 170 && f.bn === 4 && f.d2 === 18)(en1092(108)));
    // датчик давления: значения конструкции из документа (разбор analiz.js) → детали
    const a = M3.analyze({ id: 'd', name: 'Датчик давления Метран-150', kind: 'text', pages: ['Датчики давления Метран-150. Датчик избыточного давления, штуцер M20x1,5. Индикатор ЖКИ. Корпус электроники двухкамерный.'] });
    const m = M3.buildModel(a), t2 = tplOf('datchik-davleniya'), lib2 = await loadLib(t2, detIO);
    const v2 = Object.fromEntries(Object.entries(m.values).map(([k, x]) => [k, x.v]));
    const in2 = resolve(t2, templateScope(t2, v2, { k: 0 }), lib2), J = id => in2.find(i => i.id === id);
    const want = Object.keys(v2).filter(k => ['conn', 'ind', 'hous'].includes(k));
    ok('документ → деталь (датчик давления): присоединение, индикатор, корпус из разбора доходят до деталей',
      want.length > 0 && (v2.conn === undefined || J('shtucer').P.vid === v2.conn) && (v2.ind === undefined || (J('korpus').P.ind === v2.ind)) && (v2.hous === undefined || J('korpus').detail === (v2.hous ? 'korpus-cilindricheskij' : 'korpus-elektroniki')), v2);
  }

  /* ---------- старые модели открываются ---------- */
  {
    // параметры шаблонов до 18.12: всё, что могли сохранить пользователь (toir-3d-<id>) и разбор документа (values), осталось
    const old = {
      'pdt-koplanarnyj': ['color', 'maker', 'model', 'A', 'B', 'C', 'Hf', 'Dm', 'Hm', 'Dh', 'Lh', 'Hman', 'Ll', 'Dp', 'pe', 'beta', 'conn', 'elec'],
      'datchik-davleniya': ['conn', 'hous', 'ind', 'ng', 'color', 'maker', 'model', 'Dm', 'Hm', 'Dh', 'Lh', 'Hs', 'Dp']
    };
    for (const [tid, ids] of Object.entries(old)) {
      const have = new Set(tplOf(tid).params.map(p => p.id));
      ok(`${tid}: параметры прежних моделей на месте (сохранённые размеры и значения из документа применяются)`, ids.every(x => have.has(x)), ids.filter(x => !have.has(x)));
    }
    const pribor = dev;   // встроенная модель Rosemount 3051CD
    const t = tplOf(pribor.template), lib = await loadLib(t, detIO), have = new Set(t.params.map(p => p.id));
    ok('встроенная модель 3051CD: значения из описания прибора — параметры шаблона', Object.keys(pribor.values || {}).every(k => have.has(k)), Object.keys(pribor.values || {}).filter(k => !have.has(k)));
    const vals = Object.fromEntries(Object.entries(pribor.values || {}).map(([k, x]) => [k, x.v]));
    let fine = true; try { resolve(t, templateScope(t, vals, { k: 0 }), lib); } catch (e) { fine = String(e); }
    ok('встроенная модель 3051CD собирается из деталей', fine === true, fine);
    // шаблоны старого формата (parts из примитивов) не тронуты и описывают свои детали без библиотеки
    for (const tid of ['rashodomer-uz', 'rashodomer-vihr', 'rashodomer-termo', 'gazoanalizator']) {
      const tt = tplOf(tid);
      ok(`${tid}: старый формат (parts) — детали без библиотеки`, !tt.assembly && allPicks(tt, {}).size > 3);
    }
    ok('версия разбора не менялась: модели пользователей не пересобираются из-за библиотеки', M3.VERSION === 4);
  }
}
