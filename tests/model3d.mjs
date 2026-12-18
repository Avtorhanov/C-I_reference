// Проверка расчёта сигнала 3D-стенда: node tests/model3d.mjs
import { readFileSync } from 'node:fs';
import { createSim, defaults, checkRange } from '../js/model3d/signal.js';
import { loadLib, partsMeta, allPicks } from '../js/model3d/detali.js';
// библиотека деталей в node: описания и генераторы из js/model3d/detali/
const detIO = { json: async n => JSON.parse(readFileSync(new URL('../js/model3d/detali/' + n, import.meta.url))), module: async n => import(new URL('../js/model3d/detali/' + n, import.meta.url).href) };
const picksOf = async t => allPicks(t, await loadLib(t, detIO));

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
{
  const picks = await picksOf(tpl);
  ok('у каждой неисправности шаблона есть деталь', tpl.faults.every(f => f.parts.every(p => picks.has(p.split('#')[0]))));
  ok('у каждого параметра есть деталь', tpl.params.every(p => p.parts.every(id => picks.has(id))));
}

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
  const t = tplOf(id), pk = await picksOf(t);   // старый формат (parts) и сборка из деталей (assembly)
  ok(`${id}: у неисправностей есть детали`, t.faults.every(f => f.parts.every(p => pk.has(p.split('#')[0]))));
  ok(`${id}: у параметров есть детали`, t.params.every(p => p.parts.every(q => pk.has(q))));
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
  st.faults.clear(); st.v = 16; for (let i = 0; i < 5; i++) r = sim.step(st, 0.05, vals);
  ok('УЗ: выше шкалы — 20 мА, состояние «выше шкалы» и сообщение', near(r.I, 20) && r.state === 'range' && r.over && !!r.msg, [r.I, r.state, r.msg]);
  st.v = 2; for (let i = 0; i < 5; i++) r = sim.step(st, 0.05, vals);
  ok('УЗ: в шкале — норма, без сообщения', r.state === 'ok' && !r.msg, [r.state, r.msg]);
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

// ---------- 17.12: вид по названию и первым страницам, конструкция и подписи к рисункам из текста, новые шаблоны ----------
import { termoDefaults, termoSim, boff } from '../js/model3d/sim/raschet.js';
{
  // тепловой расходомер упоминает «газоанализатор» и много раз «сенсор» — это не газоанализатор
  const tm = doc('РЭ t-mass 300', 'Proline t-mass I 300 HART\nРасходомер-счетчик термально-массовый\nСенсор. Сенсор. Сенсор. Сенсор.\nподключение газоанализатора\nПринцип измерения Измерение массового расхода на основе принципа термической дисперсии.\nДлина вставной трубки Диапазон коррекции (глубина врезки)\n235 9 100 до 235 3,9 до 9,3\nопция G «4-строчный, с подсветкой»');
  const a = M3.analyze(tm);
  ok('t-mass → тепловой расходомер, не газоанализатор', a.ok && a.template === 'rashodomer-termo', a.template || a.why);
  ok('t-mass: врезной датчик, 4 строки, длина 235 мм', a.found.cons.ins.v === 0 && a.found.cons.dl.v === 4 && a.found.cons.Lp.v === 235, a.found.cons);
  ok('датчик давления — свой шаблон', M3.analyze(doc('Датчик давления Метран', 'Датчики давления Метран-150. Датчик избыточного давления, штуцер M20x1,5. Индикатор ЖКИ.')).template === 'datchik-davleniya');
  ok('расходомер переменного перепада — перепадчик', M3.analyze(doc('Расходомеры переменного перепада давления', 'Расходомер переменного перепада давления с диафрагмой. Датчик давления.')).template === 'pdt-koplanarnyj');
  const pos = M3.analyze(doc('Fieldvue DVC 6200', 'Цифровой контроллер клапана Fieldvue DVC6200 — позиционер. Позиционер устанавливается на привод.'));
  // до 18.12 — «позиционер — шаблона пока нет»; теперь свой шаблон (регулирующий клапан с МИМ и позиционером)
  ok('позиционер (DVC6200) → шаблон klapan-pozicioner', pos.ok && pos.template === 'klapan-pozicioner', pos.template || pos.why);
  // УЗ: конструкция из текста РЭ UFM 3030 (строки как в документе)
  const ufm = doc('ufm-3030-rpe', 'Измерение с помощью трех ультразвуковых лучей\nПуть 1 = нижний путь, путь 2 = средний путь, путь 3 = верхний путь\nкомпактного расходомера (UFM 3030 K)\nснятия передней (стеклянной) крышки отсека с электроникой\n1. 1-я линия (верхняя) строка\n3. 3-я строка (нижняя) дисплея с маркерами\n4. Поле компаса для обозначения ошибок\n5. Клавиши управления для программирования\n6. Магнитные датчики для программирования\nлевый крайний датчик соответствует левой клавише, правый — правой, верхний — центральной клавише\nиспользуйте отдельные кабельные вводы. KROHNE KROHNE');
  const u = M3.analyze(ufm, 'rashodomer-uz').found.cons;
  ok('УЗ: 3 луча, пути друг над другом, компактное, круглый корпус', u.nb.v === 3 && u.layout.v === 0 && u.ver.v === 0 && u.conv.v === 0, u);
  ok('УЗ: дисплей 3 строки, 3 клавиши, магнитные датчики, 2 ввода, KROHNE', u.dl.v === 3 && u.keys.v === 3 && u.mag.v === 1 && u.ng.v === 2 && u.maker.v === 'KROHNE', u);
  ok('УЗ: у значения конструкции — страница и строка', /^текст документа: «Путь 1/.test(u.layout.src), u.layout.src);
  // подписи к рисунку устройства — в модель, по ним 3D называет детали
  const leg = M3.analyze(doc('Прибор', 'Ультразвуковой расходомер, время прохождения.\n3.1 Конструкция прибора\n1 Крышка клеммного отсека\n2 Дисплей\n3 Корпус преобразователя\n4 Крышка отсека электроники\n5 Датчик'), 'rashodomer-uz');
  ok('подписи к рисунку: 5 позиций по порядку', leg.found.parts.filter(x => x.n).map(x => x.n).join(',') === '1,2,3,4,5', leg.found.parts);
  const chk = M3.analyze(doc('Прибор', 'Газоанализатор.\n1 Надежно ли затянуты монтажные болты и гайки газоанализатора, проверить\n2 Убедиться, что все соединения выполнены правильно и надёжно\n3 Проверить работу индикации прибора по таблице'), 'gazoanalizator');
  ok('перечень проверок — не подписи к рисунку', !chk.found.parts.some(x => x.n), chk.found.parts);
  const m = M3.buildModel(a);
  ok('модель: версия разбора, конструкция и подписи в описании', m.v === M3.VERSION && m.values.ins.v === 0 && Array.isArray(m.docParts) && Array.isArray(m.picPages));
  // модель прежней версии пересобирается по документу с тем же id; вид, выбранный вручную, остаётся
  const old = { id: 'u-old', v: 1, template: 'gazoanalizator', about: 'Создано (вид прибора выбран вручную).', created: 1 };
  const up = M3.upgrade(old, tm);
  ok('старая модель обновляется: тот же id, ручной выбор вида сохранён', up && up.id === 'u-old' && up.template === 'gazoanalizator' && up.v === M3.VERSION, up && up.template);
  ok('модель текущей версии не пересобирается', M3.upgrade(m, tm) === null);
  // шаблоны: у деталей и неисправностей связи, выражения docKey компилируются
  for (const id of ['rashodomer-uz', 'rashodomer-vihr', 'rashodomer-termo', 'gazoanalizator', 'datchik-davleniya', 'pdt-koplanarnyj']) {
    const t = tplOf(id), lib = await loadLib(t, detIO), picks = allPicks(t, lib), has = p => picks.has(String(p).split('#')[0]);   // «pp#1» — деталь из повтора
    ok(`${id}: связи деталей у неисправностей и параметров`, t.faults.every(f => f.parts.every(has)) && t.params.every(p => (p.parts || []).every(has)));
    ok(`${id}: docKey — правильные выражения`, partsMeta(t, lib).every(x => { try { if (x.docKey) new RegExp(x.docKey, 'iu'); return true; } catch (e) { return false; } }));
  }
  // лучи: снизу вверх, у трёх — ±zc
  ok('boff: 3 луча → −0,5 / 0 / 0,5', [0, 1, 2].map(k => boff(k, 3, 0.5)).join() === '-0.5,0,0.5');
  ok('boff: 5 лучей — по возрастанию', [0, 1, 2, 3, 4].map(k => boff(k, 5)).every((x, i, a) => !i || x > a[i - 1]));
  // УЗ: 5 лучей; газ при путях друг над другом выбивает прежде всего верхний путь
  const sim5 = uzSim(aU.doc ? M3.buildModel(aU) : M3.buildModel(aU)), st5 = uzDefaults(M3.buildModel(aU)); st5.v = 2;
  ok('УЗ: 5 лучей — 5 путей в расчёте', sim5.step(st5, 0.1, { Dv: 96, phi: 45, zc: 0.5, nb: 5, layout: 0 }).beams.length === 5);
  st5.faults.add('gas'); let top = 0, low = 0;
  for (let i = 0; i < 400; i++) { const r = sim5.step(st5, 0.4, { Dv: 96, phi: 45, zc: 0.5, nb: 3, layout: 0 }); if (!r.beams[2].on) top++; if (!r.beams[0].on) low++; }
  ok('УЗ: газ вверху трубы — верхний путь пропадает чаще нижнего', top > low * 2, [top, low]);
  // тепловой: расход растёт со скоростью, налёт занижает, обрыв — 0 мА
  const dT = M3.buildModel(a), simT = termoSim(dT), stT = termoDefaults(dT); stT.tau = 0;
  const q = v => { stT.v = v; return simT.step(stT, 0.1, { Dp: 150 }); };
  const r10 = q(10), r20 = q(20);
  ok('тепловой: массовый расход ∝ скорости, мощность нагрева растёт', near(r20.Qm / r10.Qm, 2, 0.02) && r20.P > r10.P, [r10.Qm, r20.Qm]);
  ok('тепловой: воздух 10 м/с в DN150 → ρ·v·S', near(r10.Qm, 1.293 * 10 * Math.PI * 0.15 * 0.15 / 4 * 3600, 0.5), r10.Qm);
  stT.faults.add('dirt'); const rd = q(10); stT.faults.clear();
  ok('тепловой: налёт занижает расход', rd.Qm < r10.Qm * 0.8, rd.Qm);
  stT.faults.add('open'); ok('тепловой: обрыв цепи — 0 мА', q(10).I === 0); stT.faults.clear();
}
{ // датчик избыточного давления: засор линии застывает весь сигнал
  const g = JSON.parse(JSON.stringify(dev)); g.signal.gauge = true;
  const st = defaults(g); st.dp = 200; const sim = createSim(g);
  for (let t = 0; t < 5; t += 0.016) sim.step(st, 0.016);
  st.faults.add('clog_H'); sim.step(st, 0.016); st.dp = 400; let r; for (let t = 0; t < 5; t += 0.016) r = sim.step(st, 0.016);
  ok('датчик давления: засор — показание застыло на 200', near(r.sensed, 200, 0.5), r.sensed);
}

// ---------- сужающее устройство: профиль давления и Q ~ √ΔP (наглядность 3D, 17.12) ----------
{
  const { dpProfile, dpLoss, qFromDp, VENA_D } = await import('../js/model3d/sim/raschet.js');
  ok('Q ~ √ΔP: четверть перепада — половина расхода', near(qFromDp(155.4, 621.6), 0.5, 1e-9));
  ok('Q ~ √ΔP: вдвое больше расход — вчетверо больше перепад', near(qFromDp(4, 1) / qFromDp(1, 1), 2, 1e-9));
  ok('перепад 0 и отрицательный — расход 0', qFromDp(0, 10) === 0 && qFromDp(-3, 10) === 0);
  ok('до диафрагмы давление полное', dpProfile(-2, 0.6) === 1);
  ok('минимум давления — в сжатом сечении', dpProfile(VENA_D, 0.6) === 0 && dpProfile(0, 0.6) > 0 && dpProfile(1, 0.6) > 0);
  ok('потеря 1 − β^1,9: β 0,6 → 0,62', near(dpLoss(0.6), 0.621, 0.002), dpLoss(0.6));
  ok('давление восстанавливается не целиком', near(dpProfile(10, 0.6), 1 - dpLoss(0.6), 1e-9) && dpProfile(10, 0.6) < 1);
  let mono = true; for (let x = -0.3; x < VENA_D; x += 0.01) if (dpProfile(x + 0.01, 0.6) > dpProfile(x, 0.6) + 1e-12) mono = false;
  ok('от диафрагмы до сжатого сечения давление только падает', mono);
}

// ---------- принцип работы: шаги шаблонов ссылаются на свои детали ----------
for (const id of ['pdt-koplanarnyj', 'datchik-davleniya', 'rashodomer-uz', 'rashodomer-vihr', 'rashodomer-termo', 'gazoanalizator']) {
  const t = JSON.parse(readFileSync(new URL(`../js/model3d/shablony/${id}.json`, import.meta.url))), ids = await picksOf(t);
  const miss = (t.principle || []).flatMap(st => [...st.focus, ...(st.ctx || []), ...(st.hl || [])].filter(x => !ids.has(x)).map(x => st.t + ': ' + x));
  ok(`${id}: шаги «Принцип работы» есть и ссылаются на детали шаблона`, (t.principle || []).length >= 2 && !miss.length, miss);
}

// ---------- библиотека деталей (18.12): реестр, порты, параметры, подвижные части, бюджет ----------
await import('./detali.mjs').then(m => m.run(ok, near, { M3, dev, tplOf, detIO }));

// ---------- термопреобразователь (ТС, ТП) в гильзе: вид по тексту документа, конструкция, расчёт (шаг 4) ----------
{
  const { ptR, ptT, tcE, TC, tpDefaults, tpSim } = await import('../js/model3d/sim/termopreobrazovatel.js');
  const pdf = (name, pages) => ({ id: name, name, kind: 'pdf', pages });
  // фрагменты по образцу карточки docs/kartochki/rosemount-644.md (не текст руководства)
  const d644 = pdf('Датчики температуры Rosemount 644, Rosemount 3144Р. Руководство по эксплуатации', ['Датчики температуры Rosemount 644 и 3144Р: измерительный преобразователь и первичный преобразователь — термопреобразователь сопротивления Pt100 или термопара типов J, K, N, T.', 'Диагностика ПП: при обрыве или коротком замыкании первичного преобразователя выходной сигнал устанавливается в уровень аварии.\nСигнал отказа: низкий 3,75 мА, высокий 21,75 мА\nНасыщение: низкое 3,9 мА, высокое 20,5 мА\nДемпфирование 5 с', 'Стандартная конфигурация: Pt100 4-проводной, 4 мА = 0 °C, 20 мА = 100 °C. Преобразователь 644H монтируется в соединительную головку.']);
  const a = M3.analyze(d644);
  ok('Rosemount 644 → термопреобразователь (раньше — «шаблона нет»)', a.ok && a.template === 'termopreobrazovatel', a.template || a.why);
  const c = a.found.cons;
  ok('644: ТС Pt100, 4-проводная, преобразователь в головке, Rosemount', c.vid.v === 0 && c.ts.v === 0 && c.nw.v === 4 && c.ip.v === 1 && c.maker.v === 'Rosemount', c);
  const m = M3.buildModel(a), s = m.signal;
  ok('644: шкала 0…100 °C, авария 21,75 / 3,75, насыщение 20,5 / 3,9, демпфирование 5 с — со страницами', s.lrv.v === 0 && s.urv.v === 100 && s.alarm.hi === 21.75 && s.alarm.lo === 3.75 && s.sat.hi === 20.5 && s.sat.lo === 3.9 && s.damp.v === 5 && /^с\. 3/.test(s.lrv.src) && /^с\. 2/.test(s.alarm.src), s);
  ok('644: обрыв и КЗ из документа', !!m.faults.open && !!m.faults.short);
  const tp = M3.analyze(pdf('Термопреобразователь ТХА', ['Термопреобразователь ТХА-0193 (термопара тип K) с приварной защитной гильзой. Компенсация холодного спая.']));
  ok('ТХА → термопара типа K, гильза приварная', tp.template === 'termopreobrazovatel' && tp.found.cons.vid.v === 1 && tp.found.cons.tc.v === 0 && tp.found.cons.gv.v === 1, tp.found && tp.found.cons);
  const ts = M3.analyze(pdf('ТСП-100П', ['Термопреобразователь сопротивления ТСП, НСХ 100П, 3-проводная схема, резьбовая гильза М20×1,5.']));
  ok('ТСП → ТС, 3-проводная, гильза резьбовая', ts.template === 'termopreobrazovatel' && ts.found.cons.vid.v === 0 && ts.found.cons.nw.v === 3 && ts.found.cons.gv.v === 0, ts.found && ts.found.cons);
  // соседи не перехватываются: тепловой расходомер с термометрами сопротивления, датчик давления с датчиком температуры
  ok('t-mass с термометрами Pt100 — тепловой расходомер', M3.analyze(pdf('Тепловой расходомер t-mass', ['Расходомер термомассовый t-mass. Два термометра сопротивления Pt100: нагреваемый и опорный. Принцип термической дисперсии.'])).template === 'rashodomer-termo');
  ok('датчик давления со встроенным датчиком температуры — датчик давления', M3.analyze(pdf('Датчик давления Метран-150', ['Датчики давления Метран-150. Датчик избыточного давления, штуцер M20x1,5. Встроенный датчик температуры для компенсации.'])).template === 'datchik-davleniya');
  // шаблон: связи деталей, принцип
  const t = tplOf('termopreobrazovatel'), pk = await picksOf(t);
  ok('термопреобразователь: у неисправностей и параметров есть детали', t.faults.every(f => f.parts.every(p => pk.has(p))) && t.params.every(p => p.parts.every(q => pk.has(q))));
  const miss = t.principle.flatMap(st => [...st.focus, ...(st.ctx || []), ...(st.hl || [])].filter(x => !pk.has(x)));
  ok('термопреобразователь: шаги «Принцип работы» ссылаются на детали', t.principle.length >= 3 && !miss.length, miss);
  // МЭК 60751: Pt100 — 100 Ом при 0 °C, 138,51 при 100 °C, 60,26 при −100 °C; обратный пересчёт
  ok('Pt100 по МЭК 60751: 0 / 100 / −100 °C → 100 / 138,51 / 60,26 Ом', near(ptR(0), 100, 1e-9) && near(ptR(100), 138.5055, 0.001) && near(ptR(-100), 60.2558, 0.001), [ptR(100), ptR(-100)]);
  ok('Pt100: обратный пересчёт R → t (−150, 0, 420 °C)', [-150, 0, 420].every(x => near(ptT(ptR(x)), x, 1e-6)));
  ok('Pt1000 = 10 × Pt100', near(ptR(250, 1000), 10 * ptR(250), 1e-9));
  ok('ТП: ЭДС ~ разности рабочего и холодного спаев', near(tcE(500, 25, 0), TC[0].S * 475, 1e-12) && tcE(25, 25, 0) === 0);
  const run = (vals, f, secs = 60, setup) => { const st = tpDefaults(m); st.tau = 0; st.damp = 0; if (setup) setup(st); const sim = tpSim(m); let r; for (let x = 0; x < secs; x += 0.1) r = sim.step(st, 0.1, vals); return r; };
  let r = run({ vid: 0, ts: 0, nw: 4 }, null, 1, st => { st.T = 50; st.Rl = 10; });
  ok('ТС 4-проводная: 50 °C → 12 мА, линия не мешает', near(r.pv, 50, 1e-6) && near(r.I, 12, 1e-6), [r.pv, r.I]);
  r = run({ vid: 0, ts: 0, nw: 2 }, null, 1, st => { st.T = 50; st.Rl = 5; });
  ok('ТС 2-проводная: 2 × 5 Ом → около +26 °C', near(r.pv - 50, 26, 0.7), r.pv);
  r = run({ vid: 0, ts: 0, nw: 4 }, null, 1, st => { st.T = 50; st.faults.add('open'); });
  ok('обрыв ТС → ток аварии из документа 21,75 мА', near(r.I, 21.75) && r.state === 'alarm', r.I);
  r = run({ vid: 0, ts: 0, nw: 4 }, null, 1, st => { st.T = 50; st.faults.add('short'); st.level = 'lo'; });
  ok('КЗ ТС, низкий уровень → 3,75 мА', near(r.I, 3.75), r.I);
  r = run({ vid: 1, tc: 0 }, null, 1, st => { st.T = 80; st.Tamb = 35; });
  ok('ТП: компенсация холодного спая — показание не зависит от температуры головки', near(r.pv, 80, 1e-9) && near(r.E, TC[0].S * 45, 1e-12), [r.pv, r.E]);
  r = run({ vid: 0, ts: 0, nw: 4 }, null, 1, st => { st.T = 150; });
  ok('выше ВПИ → насыщение 20,5 мА', near(r.I, 20.5) && r.state === 'range', r.I);
  { // гильза: через τ — 63 % скачка; с отложениями — медленнее
    const st = tpDefaults(m); st.damp = 0; st.tau = 10; st.T = 0; const sim = tpSim(m); sim.step(st, 0.1, { vid: 0 });
    st.T = 100; let q; for (let x = 0; x < 10 - 1e-9; x += 0.05) q = sim.step(st, 0.05, { vid: 0 });
    const st2 = tpDefaults(m); st2.damp = 0; st2.tau = 10; st2.T = 0; const sim2 = tpSim(m); sim2.step(st2, 0.1, { vid: 0 });
    st2.faults.add('dirt'); st2.T = 100; let q2; for (let x = 0; x < 10 - 1e-9; x += 0.05) q2 = sim2.step(st2, 0.05, { vid: 0 });
    ok('гильза τ = 10 с: через 10 с — ~63 % скачка; отложения — медленнее', near(q.Tw, 63.2, 0.5) && q2.Tw < q.Tw * 0.5, [q.Tw, q2.Tw]);
  }
}
// ---------- регулирующий клапан с МИМ и позиционером (18.12): вид по тексту, разбор, расчёт ----------
{
  const { klapanSim, klapanDefaults, harFlow, gaugeScale } = await import('../js/model3d/sim/klapan-pozicioner.js');
  const kv = (name, text) => M3.analyze(doc(name, text));
  const cases = [
    ['Fisher DVC6200 руководство', 'Цифровой контроллер клапана Fisher FIELDVUE DVC6200. Давление питания: минимум на 0,3 бар выше требуемого приводу; максимум 10,0 бар.\nХод: линейный 6,5–606 мм; поворот 45–90°.\nВход 4–20 мА, без перезапуска микропроцессора — 3,5 мА.'],
    ['4150-fv-217b positioner', 'Электропневматический позиционер Тип 3730-3 с HART-протоколом SAMSON.\nВоздух питания: 1,4…7 бар\nХод: прямой монтаж на 3277 — от 3,6 до 30 мм\nМинимальный ток 3,6 мА для дисплея и 3,8 мА для работы.\nХарактеристика: линейная, равнопроцентная.\nКабельный ввод M20×1,5'],
    ['Samson 3731_3_Коды', 'Перечень кодов. 57 Контур регулятора: привод заблокирован. 53 Время инициализации: нет воздуха, негерметичность. 63 w слишком мал. 50 x > допустимого диапазона: штифт.'],
    ['TS600 manual', 'Tissin TS600 Electro-pneumatic positioner. Давление питания 0,14–0,7 МПа. Входной сигнал 4–20 мА DC. Моментный двигатель, заслонка-сопло, пилотный клапан.'],
    ['Регулирующий клапан', 'Клапан регулирующий седельный с мембранным исполнительным механизмом. Ход штока 25 мм. Воздух открывает (НЗ).'],
    ['Control valve', 'Control valve with diaphragm actuator and positioner, air to open.']
  ];
  for (const [n, t] of cases) { const a = kv(n, t); ok(`клапан: «${n}» → klapan-pozicioner`, a.ok && a.template === 'klapan-pozicioner', a.template || a.why); }
  const dvc = kv(...cases[0]), sam = kv(...cases[1]), ts = kv(...cases[3]), cod = kv(...cases[2]);
  ok('клапан: DVC6200 — питание до 10 бар, ход 6,5–606 мм, мин. ток 3,5 мА со страницей', dvc.found.psup.max === 10 && dvc.found.psup.min === null && dvc.found.stroke.min === 6.5 && dvc.found.stroke.max === 606 && dvc.found.imin.v === 3.5 && /^текст документа: «/.test(dvc.found.stroke.src), dvc.found);
  ok('клапан: SAMSON 3730-3 — 1,4…7 бар, ход 3,6–30 мм, 3,8 мА для работы, ввод M20×1,5', sam.found.psup.min === 1.4 && sam.found.psup.max === 7 && sam.found.stroke.min === 3.6 && sam.found.imin.v === 3.8 && sam.found.cons.vvod.v === 'M20×1,5', [sam.found.psup, sam.found.stroke, sam.found.imin, sam.found.cons.vvod]);
  ok('клапан: TS600 — 0,14–0,7 МПа → 1,4–7 бар', ts.found.psup.min === 1.4 && ts.found.psup.max === 7, ts.found.psup);
  ok('клапан: коды SAMSON 3731-3 — неисправности из документа (заедание, утечка, обратная связь, малый ток)', ['stick', 'leak', 'fb', 'lowI'].every(k => cod.found.faults[k]), cod.found.faults);
  ok('клапан: «воздух открывает» → НЗ', kv(...cases[4]).found.cons.act.v === 0);
  const m = M3.buildModel(sam);
  ok('клапан: модель — давление питания в диапазоне документа, сигнал со страницами', m.values.psup.v === 2 && /1,4…7 бар/.test(m.values.psup.src) && m.signal.imin.v === 3.8 && m.isa.startsWith('ZC'), m.values.psup);
  const t = tplOf('klapan-pozicioner'), lib = await loadLib(t, detIO), picks = allPicks(t, lib), has = p => picks.has(String(p).split('#')[0]);
  ok('klapan-pozicioner: связи деталей у неисправностей, параметров и шагов принципа', t.faults.every(f => f.parts.every(has)) && t.params.every(p => (p.parts || []).every(has)) && t.principle.length >= 3 && t.principle.every(st => [...st.focus, ...(st.ctx || [])].every(has)));
  ok('klapan-pozicioner: 3–5 неисправностей, у типовых — пометка', t.faults.length >= 3 && t.faults.length <= 5 && t.faults.filter(f => f.typical).length >= 3);
  // расчёт: 12 мА → 50 % хода; НЗ без воздуха закрывается, НО открывается; утечка — не доходит; заедание — рывками
  const run = (vals, mod, secs = 20) => { const st = klapanDefaults(m), sim = klapanSim(m); mod && mod(st); let r; for (let i = 0; i < secs / 0.02; i++) r = sim.step(st, 0.02, vals); return { r, st, sim }; };
  const V = { act: 0, har: 0, psup: 2, p0: 0.2, p1: 1 };
  let r = run(V).r;
  ok('клапан: 12 мА → ход 50 %, давление в середине диапазона пружин 0,6 бар', near(r.x, 0.5, 0.01) && near(r.pa, 0.6, 0.02), [r.x, r.pa]);
  r = run(V, st => { st.I = 20; }).r; ok('клапан: 20 мА → полный ход, расход 100 % (линейная)', near(r.x, 1, 0.01) && near(r.flow, 1, 0.01), [r.x, r.flow]);
  r = run(Object.assign({}, V, { act: 1 })).r; ok('клапан НО: 12 мА → ход 50 %', near(r.x, 0.5, 0.01), r.x);
  r = run(V, st => { st.faults.add('noair'); }).r; ok('клапан НЗ: нет воздуха — закрыт', r.x < 0.01 && r.state === 'alarm', r.x);
  r = run(Object.assign({}, V, { act: 1 }), st => { st.faults.add('noair'); }).r; ok('клапан НО: нет воздуха — открыт', r.x > 0.99, r.x);
  r = run(V, st => { st.faults.add('lowI'); }).r; ok('клапан: ток ниже минимального — позиционер не регулирует, положение безопасности', !r.working && r.x < 0.01 && near(r.I, 3.0, 0.01), [r.I, r.x]);
  r = run(V, st => { st.I = 20; st.faults.add('leak'); }).r; ok('клапан: утечка мембраны — выход упёрся в питание, ход меньше задания', near(r.pOut, 2, 0.01) && r.x < 0.95, [r.pOut, r.x]);
  r = run(V, st => { st.faults.add('fb'); }).r; ok('клапан: разрегулировка обратной связи — ход по шкале не равен заданию', Math.abs(r.x - r.w) > 0.04, [r.x, r.w]);
  { const st = klapanDefaults(m), sim = klapanSim(m); st.faults.add('stick'); const xs = new Set(); for (let i = 0; i < 3000; i++) { st.I = 4 + 16 * (0.5 + 0.4 * Math.sin(i * 0.004)); xs.add(sim.step(st, 0.02, V).x.toFixed(3)); }
    ok('клапан: заедание штока — ход ступеньками (мало разных положений)', xs.size < 120, xs.size); }
  ok('клапан: равнопроцентная — 50 % хода ≈ 14 % расхода, закрыт — 0', near(harFlow(0.5, 1), Math.pow(50, -0.5), 1e-9) && harFlow(0, 1) === 0 && harFlow(0.5, 0) === 0.5);
  ok('клапан: шкала манометров не меньше 1,25 питания', gaugeScale(2) === 2.5 && gaugeScale(7) === 10);
  // прежние виды не перехвачены: расходомеры, газоанализатор, датчики (вид по их документам — выше)
  ok('клапан: тепловой расходомер с «регулирующим клапаном» в тексте остаётся тепловым', M3.analyze(doc('РЭ t-mass 300', 'Proline t-mass I 300 HART\nРасходомер-счетчик термально-массовый\nПеред регулирующим клапаном нужен прямой участок.')).template === 'rashodomer-termo');
  ok('клапан: газоанализатор с реле на исполнительные механизмы остаётся газоанализатором', M3.analyze(doc('Газоанализатор', 'Газоанализатор стационарный. Реле управляют исполнительными механизмами. Диапазон 0–100 % НКПР.')).template === 'gazoanalizator');
}
// ---------- показывающий манометр (18.12): вид по тексту документа, конструкция, расчёт стрелки ----------
{
  const { manoSim, manoDefaults, KIN, scaleOf } = await import('../js/model3d/sim/manometr.js');
  const mp = doc('Манометр показывающий МП4-У', 'Манометры показывающие МП4-У. Чувствительный элемент — трубчатая пружина (трубка Бурдона).\nДиапазон показаний 0...1,6 МПа\nКласс точности 1,5\nДиаметр корпуса 100 мм\nШтуцер радиальный М20х1,5');
  const a = an(mp, 'manometr');
  ok('манометр: шкала, класс, диаметр из документа', a.found.range.lo === 0 && a.found.range.hi === 1.6 && a.found.range.unit === 'МПа' && a.found.cls.v === 1.5 && a.found.D.v === 100, a.found);
  ok('манометр: трубка Бурдона, радиальный штуцер, единица — конструкция со строкой', a.found.cons.el.v === 0 && a.found.cons.shtu.v === 0 && a.found.cons.ed.v === 'МПа' && /^текст документа: «/.test(a.found.cons.el.src), a.found.cons);
  const nap = an(doc('Тягонапоромер ТНМП-52', 'Тягонапоромеры сильфонные. Чувствительный элемент — сильфон.\nДиапазон показаний от -1,6 до 1,6 кПа\nОсевой штуцер'), 'manometr');
  ok('напоромер: сильфон, осевой штуцер, шкала −1,6…1,6 кПа', nap.found.cons.el.v === 1 && nap.found.cons.shtu.v === 1 && nap.found.range.lo === -1.6 && nap.found.range.unit === 'кПа', nap.found);
  ok('манометр цифровой — датчик давления, не стрелочный манометр', M3.analyze(doc('Манометр цифровой ДМ5002', 'Манометр цифровой электронный. Диапазон 0...10 МПа, преобразователь давления, индикатор.')).template === 'datchik-davleniya');
  ok('дифманометр — перепадчик, не стрелочный манометр', M3.analyze(doc('Дифманометр ДСП-4', 'Дифманометр показывающий сильфонный для измерения перепада давления.')).template === 'pdt-koplanarnyj');
  ok('образцовый и грузопоршневой манометр в РЭ датчика не перехватывают вид', M3.analyze(doc('Датчик давления', 'Датчики давления Метран-150. Датчик избыточного давления. Поверка: образцовый манометр, грузопоршневой манометр, эталонный манометр.')).template === 'datchik-davleniya');
  ok('манометрический термометр — не манометр', M3.analyze(doc('Термометр манометрический', 'Термометр манометрический показывающий: термобаллон, капилляр, манометрическая пружина.')).template !== 'manometr');
  const m = M3.buildModel(a);
  ok('модель манометра: пределы, класс и диаметр — в параметры шаблона, расчёт по ним', m.values.Pv.v === 1.6 && m.values.kl.v === 1.5 && m.values.D.v === 100 && m.signal.hi.v === 1.6 && m.signal.unit === 'МПа');
  const t = tplOf('manometr'), lib = await loadLib(t, detIO), ids = allPicks(t, lib);
  ok('manometr: шаги «Принцип работы» есть и ссылаются на детали шаблона', t.principle.length >= 3 && t.principle.every(st => [...st.focus, ...(st.ctx || []), ...(st.hl || [])].every(x => ids.has(x))));
  ok('manometr: связи деталей у неисправностей и параметров', t.faults.every(f => f.parts.every(p => ids.has(p))) && t.params.every(p => p.parts.every(q => ids.has(q))));
  // расчёт: давление → деформация → стрелка на 270°
  const sim = manoSim(m), st = manoDefaults(m), vals = { Pn: 0, Pv: 1.6, kl: 1.5, el: 0 };
  const go = (p, n = 200) => { st.p = p; let r; for (let i = 0; i < n; i++) r = sim.step(st, 0.02, vals); return r; };
  let r = go(0.8);
  ok('манометр: середина шкалы → стрелка 135°, показание 0,8', near(r.deg, 135, 0.1) && near(r.reading, 0.8, 0.001), [r.deg, r.reading]);
  ok('манометр: деформация пропорциональна давлению', near(go(1.2).e / go(0.4).e, 3, 1e-6));
  r = go(2.0); ok('манометр: выше шкалы — стрелка у упора, состояние «вне шкалы»', r.state === 'range' && r.f <= 1.04 + 1e-9 && r.f > 1, [r.state, r.f]);
  go(0.5); st.faults.add('clog'); r = go(1.4); st.faults.clear();
  ok('манометр: засор штуцера — стрелка застыла', near(r.reading, 0.5, 0.01), r.reading);
  st.faults.add('zero'); r = go(0); st.faults.clear(); ok('манометр: стрелка смещена — без давления +3 % шкалы', near(r.reading, 0.048, 0.002), r.reading);
  ok('манометр: допуск по классу 1,5 на шкале 1,6 — ±0,024', near(go(1).err, 0.024, 1e-9));
  ok('шкала 0…1,6: деления по 0,2, цена деления 0,05', near(scaleOf(0, 1.6).step, 0.2, 1e-9) && near(scaleOf(0, 1.6).div, 0.05, 1e-9), scaleOf(0, 1.6));
  // кинематика деталей: сектор и трибка в зацеплении, стрелка 270° на шкалу
  const k = KIN(1);
  ok('механизм: стрелка на всю шкалу — 270°, сектор — 270° / G', near(k.needleDeg(1), -270) && near(k.sectorDeg(1) * k.G, 270));
  ok('трубка: давление разгибает трубку (конец смещается), разрежение — скручивает', k.tube(k.L, 1).p[1] > k.tube(k.L, 0).p[1] && k.tube(k.L, -0.5).p[1] < k.tube(k.L, 0).p[1]);
  ok('трубка: начало (в держателе) не смещается', Math.hypot(k.tube(0, 1).p[0] - k.tube(0, 0).p[0], k.tube(0, 1).p[1] - k.tube(0, 0).p[1]) < 1e-9);
}


// «Схема» (viewer.setScheme): секция scheme шаблона — только про вид: view, cut, hide, show, labels
{
  const VIEWS = ['front', 'side', 'top'];
  for (const id of ['pdt-koplanarnyj', 'datchik-davleniya', 'rashodomer-uz', 'rashodomer-vihr', 'rashodomer-termo', 'gazoanalizator', 'termopreobrazovatel', 'klapan-pozicioner', 'manometr']) {
    const t = tplOf(id);
    ok(`${id}: есть секция «Схема»`, !!t.scheme);
    if (!t.scheme) continue;
    const sc = t.scheme, ids = await picksOf(t), names = ['hide', 'show', 'labels'];
    ok(`${id}: схема — вид из ${VIEWS.join(' / ')}`, sc.view === undefined || VIEWS.includes(sc.view), sc.view);
    ok(`${id}: схема — сечение: число, выражение или false`, sc.cut === undefined || sc.cut === false || typeof sc.cut === 'number' || typeof sc.cut === 'string', sc.cut);
    ok(`${id}: схема — только известные поля`, Object.keys(sc).every(k => ['view', 'cut', 'hide', 'show', 'labels'].includes(k)), Object.keys(sc));
    const unknown = names.flatMap(n => (sc[n] || []).filter(x => !ids.has(x)).map(x => n + ':' + x));
    ok(`${id}: схема — hide / show / labels ссылаются на детали шаблона`, names.every(n => sc[n] === undefined || Array.isArray(sc[n])) && !unknown.length, unknown);
    ok(`${id}: схема — деталь не скрыта и не показана одновременно, подписи не у скрытых`, !(sc.hide || []).some(x => (sc.show || []).includes(x) || (sc.labels || []).includes(x)));
  }
}
console.log(bad ? `\nОшибок: ${bad}` : '\nВсё сходится');
process.exit(bad ? 1 : 0);
