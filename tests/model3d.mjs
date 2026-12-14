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
console.log(bad ? `\nОшибок: ${bad}` : '\nВсё сходится');
process.exit(bad ? 1 : 0);
