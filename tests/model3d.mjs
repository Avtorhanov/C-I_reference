// Проверка расчёта сигнала 3D-стенда: node tests/model3d.mjs
import { readFileSync } from 'node:fs';
import { createSim, defaults, checkRange } from '../js/model3d/signal.js';

const dev = JSON.parse(readFileSync(new URL('../js/model3d/pribory/rosemount-3051cd.json', import.meta.url)));
const tpl = JSON.parse(readFileSync(new URL('../js/model3d/shablony/pdt-koplanarnyj.json', import.meta.url)));
let bad = 0;
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
function ok(name, cond, got) { if (!cond) { bad++; console.log('НЕТ ', name, got !== undefined ? '→ ' + JSON.stringify(got) : ''); } else console.log('да  ', name); }
function run(mod, secs = 0) {
  const st = defaults(dev); Object.assign(st, mod(st) || {});
  const sim = createSim(dev); let r = sim.step(st, 0.016);
  for (let t = 0; t < secs; t += 0.016) r = sim.step(st, 0.016);
  return { r, st, sim };
}

ok('середина шкалы → 12 мА', near(run(st => ({ dp: 310.8 }), 5).r.I, 12));
ok('ноль → 4 мА', near(run(st => ({ dp: 0 }), 5).r.I, 4));
ok('корень: 25 % перепада → 12 мА', near(run(st => ({ dp: 621.6 * 0.25, transfer: 'sqrt' }), 5).r.I, 12));
ok('выше шкалы — 20 мА и пометка', (({ r }) => near(r.I, 20) && r.state === 'range')(run(st => ({ dp: 700 }), 5)));
ok('отказ электроники, стандарт, высокий → 21,75', near(run(st => { st.faults.add('elec'); }).r.I, 21.75));
ok('отказ, NAMUR, низкий → 3,6', near(run(st => { st.faults.add('elec'); return { alarmSet: 'namur', alarmLevel: 'lo' }; }).r.I, 3.6));
ok('обрыв → 0 мА', run(st => { st.faults.add('open'); }).r.I === 0);
ok('питание 9 В → не включается', run(st => ({ U: 9 })).r.state === 'nopower');
ok('U 18 В, R 600 Ом → упор в 12,5 мА', (({ r }) => r.limited && near(r.I, 12.5))(run(st => ({ U: 18, R: 600, dp: 600 }), 5)));
ok('Rmax при 24 В = 587,25 Ом', near(run(st => ({ U: 24 })).r.Rmax, 587.25));
ok('уравнительный открыт → 4 мА', near(run(st => { st.faults.add('eq_open'); }, 5).r.I, 4));
{ // засор «+»: перепад застыл, затем расход вырос вдвое — показания растут вдвое слабее
  const st = defaults(dev); st.dp = 200; const sim = createSim(dev);
  for (let t = 0; t < 5; t += 0.016) sim.step(st, 0.016);
  st.faults.add('clog_H'); sim.step(st, 0.016); st.dp = 400; let r; for (let t = 0; t < 5; t += 0.016) r = sim.step(st, 0.016);
  ok('засор «+»: 200 → 400 мбар видится как 300', near(r.sensed, 300, 0.5), r.sensed);
}
{ // демпфирование 0,4 с: через 0,4 с — около 63 % скачка
  const st = defaults(dev); st.dp = 0; const sim = createSim(dev); sim.step(st, 0.016);
  st.dp = 621.6; let r; for (let t = 0; t < 0.4 - 1e-9; t += 0.01) r = sim.step(st, 0.01);
  ok('демпфирование 0,4 с → ~63 % через 0,4 с', near(r.pct, 63.2, 1.5), r.pct);
}
ok('шкала меньше минимальной — предупреждение', checkRange(dev, 0, 3).length > 0);
ok('у каждой неисправности шаблона есть деталь', tpl.faults.every(f => f.parts.every(p => tpl.parts.some(x => (x.group || x.id) === p))));
ok('у каждого параметра есть деталь', tpl.params.every(p => p.parts.every(id => tpl.parts.some(x => (x.group || x.id) === id))));

// ---------- расходомеры и газоанализатор: вид по тексту документа и расчёт ----------
import vm from 'node:vm';
import { uzDefaults, uzSim, vihrDefaults, vihrSim, gazDefaults, gazSim } from '../js/model3d/sim/raschet.js';
const ctx = { window: {}, localStorage: { getItem: () => null, setItem() {} }, console };
vm.runInNewContext(readFileSync(new URL('../js/model3d/analiz.js', import.meta.url), 'utf8'), ctx);
const M3 = ctx.window.Model3D;
const doc = (name, text) => ({ id: name, name, kind: 'text', pages: [text] });
const tplOf = id => JSON.parse(readFileSync(new URL(`../js/model3d/shablony/${id}.json`, import.meta.url)));
const uzDoc = doc('Ультразвуковой расходомер', 'Расходомеры ультразвуковые: трехканальный прибор с измерением разности времени прохождения ультразвуковых сигналов.\nАкустический канал образован парой пьезоэлектрических преобразователей.\nпри скорости потока 0,5-20 м/с ±0,5\nТРУБА ПУСТА Измерительная труба не полностью заполнена\nОБРЫВ_СЕНС Сенсор Х.Х не подключен');
const vihrDoc = doc('Вихревой расходомер', 'Принцип: вихревая дорожка Кармана, f=St×v/d, St — число Струхаля.\nK=N/Q\nДиапазон скорости Жидкость:0,3-7, газ:3-60, пар:2,5-60\nзаедание датчика — очистить');
const gazDoc = doc('Газоанализатор', 'Газоанализатор стационарный, инфракрасный сенсор, термокаталитический сенсор.\nДиапазон измерения: 0 - 100 % НКПР\nПорог 1 — 20 % НКПР, Порог 2 — 40 % НКПР\nНет связи с сенсором 1,5\nПревышение диапазона 22\nВремя установления Т0,9:\n− (IR) инфракрасный сенсор – от 5 сек;\n− (CT) термокаталитический сенсор – от 10 сек;');
const an = (d, id) => { const a = M3.analyze(d); ok(`вид «${d.name}» → ${id}`, a && a.ok && a.template === id, a && (a.template || a.why)); return a; };
const aU = an(uzDoc, 'rashodomer-uz'), aV = an(vihrDoc, 'rashodomer-vihr'), aG = an(gazDoc, 'gazoanalizator');
ok('документ без признаков → выбрать вручную', !M3.analyze(doc('Прочее', 'Инструкция по охране труда при работе на высоте, ограждения и страховочные системы.')).ok);
ok('выбор вручную строит модель', M3.analyze(doc('Прочее', 'Инструкция по охране труда.'), 'gazoanalizator').ok);
for (const id of ['rashodomer-uz', 'rashodomer-vihr', 'gazoanalizator']) {
  const t = tplOf(id);
  ok(`${id}: у неисправностей есть детали`, t.faults.every(f => f.parts.every(p => t.parts.some(x => (x.group || x.id) === p))));
  ok(`${id}: у параметров есть детали`, t.params.every(p => p.parts.every(q => t.parts.some(x => (x.group || x.id) === q))));
}
{ // ультразвук: v = 2 м/с, D2 = 96 мм → Q = 52,1 м³/ч; по потоку быстрее
  const dev = M3.buildModel(aU), st = uzDefaults(dev), sim = uzSim(dev), vals = { Dv: 96, phi: 45, zc: 0.5 };
  st.v = 2; st.tau = 0; let r; for (let i = 0; i < 5; i++) r = sim.step(st, 0.05, vals);
  ok('УЗ: Q = 52,1 м³/ч при 2 м/с, DN100', near(r.Q, 52.1, 0.3), r.Q);
  ok('УЗ: tAB < tBA', r.beams[0].tAB < r.beams[0].tBA);
  ok('УЗ: ток 4 + 16·Q/Qмакс', near(r.I, 4 + 16 * r.Q / st.qmax, 0.01), r.I);
  st.faults.add('sens_open'); for (let i = 0; i < 5; i++) r = sim.step(st, 0.05, vals);
  ok('УЗ: обрыв сенсора — канал 2 выключен, расход тот же', !r.beams[1].on && near(r.Q, 52.1, 0.3) && /ОБРЫВ_СЕНС/.test(r.msg), r.msg);
  st.faults.clear(); st.faults.add('empty'); r = sim.step(st, 0.05, vals);
  ok('УЗ: пустая труба — расход 0, сообщение из документа', near(r.Q, 0) && /ТРУБА ПУСТА/.test(r.msg), r.msg);
}
{ // вихревой: f = St·v/d
  const dev = M3.buildModel(aV), st = vihrDefaults(dev), sim = vihrSim(dev), vals = { dv: 100, db: 28 };
  st.v = 3; st.tau = 0; let r = sim.step(st, 0.05, vals);
  ok('вихревой: f = St·v/d', near(r.f, dev.signal.St.v * 3 / 0.028, 0.01), r.f);
  ok('вихревой: диапазоны скорости из документа', dev.signal.ranges.liq[0] === 0.3 && dev.signal.ranges.gas[1] === 60);
  st.v = 0.2; r = sim.step(st, 0.05, vals); ok('вихревой: ниже 0,3 м/с — ноль', r.Q === 0);
  st.v = 3; st.faults.add('stuck'); r = sim.step(st, 0.05, vals); ok('вихревой: заедание датчика — ноль', r.Q === 0);
  ok('вихревой: неисправность «заедание» из документа', !!dev.faults.stuck);
}
{ // газоанализатор: диффузия с T0,9, ток, пороги, обрыв
  const dev = M3.buildModel(aG), sim = gazSim(dev), st = gazDefaults(dev), vals = { sensor: 0 };
  ok('газ: диапазон, пороги, токи из документа', dev.signal.range.hi === 100 && dev.signal.alarms.length === 2 && dev.signal.currents.nosensor.v === 1.5 && dev.signal.currents.over.v === 22);
  ok('газ: T0,9 ИК 5 с из документа', dev.signal.t90[0].v === 5);
  st.c = 50; let r; let t = 0; for (; t < 5 - 1e-9; t += 0.01) r = sim.step(st, 0.01, vals);
  ok('газ ИК: за T0,9 = 5 с — 90 % концентрации', near(r.cin, 45, 0.8), r.cin);
  for (let i = 0; i < 3000; i++) r = sim.step(st, 0.01, vals);
  ok('газ ИК: 50 % НКПР → 12 мА, оба порога (20 и 40) сработали', near(r.I, 12, 0.02) && r.al[0].on && r.al[1].on, [r.I, r.al.map(a => a.on)]);
  st.c = 30; for (let i = 0; i < 3000; i++) r = sim.step(st, 0.01, vals);
  ok('газ ИК: 30 % НКПР — только порог 1', r.al[0].on && !r.al[1].on, r.al.map(a => a.on));
  st.faults.add('dirty'); r = sim.step(st, 0.01, vals); ok('газ ИК: грязная оптика — по отношению каналов показание то же', near(r.reading, st.c, 0.5), r.reading);
  st.faults.clear(); st.faults.add('nosensor'); r = sim.step(st, 0.01, vals); ok('газ: нет связи с сенсором → 1,5 мА', near(r.I, 1.5));
  st.faults.clear(); st.faults.add('poison'); for (let i = 0; i < 2000; i++) r = sim.step(st, 0.01, { sensor: 1 });
  ok('газ ТК: отравление занижает показания', r.reading < 30, r.reading);
  st.faults.clear(); st.c = 120; for (let i = 0; i < 3000; i++) r = sim.step(st, 0.01, vals); ok('газ: выше диапазона → 22 мА', near(r.I, 22));
}
console.log(bad ? `\nОшибок: ${bad}` : '\nВсё сходится');
process.exit(bad ? 1 : 0);
