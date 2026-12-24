/* Проверка движка «Принцип в 2D» (js/princip.js): node tests/princip.mjs — чистка сцен, выбор страниц, 3D в приложении не осталось. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url), root = new URL('../', import.meta.url);
const P = require('../js/princip.js'), read = f => fs.readFileSync(new URL(f, root), 'utf8');
let n = 0, bad = 0; const ok = (c, t) => { n++; if (!c) { bad++; console.log('✗ ' + t); } };

const good = { v: 1, steps: [{ page: 2, box: [0.1, 0.1, 0.9, 0.5], text: 'поток', marks: [{ t: 'flow', c: 1, pts: [[0.2, 0.2], [0.8, 0.2]] }, { t: 'label', c: 0, pts: [[0.5, 0.3]], text: 'Мембрана' }] }] };
ok(JSON.stringify(P.clean(good, 3)) === JSON.stringify(good), 'правильная сцена не меняется');
ok(P.clean(null) === null && P.clean({}) === null && P.clean({ steps: [] }) === null, 'пустая сцена → нет сцены');
ok(P.clean(good, 1) === null, 'страницы нет в документе → шаг отброшен');
const x = P.clean({ steps: [{ page: 1, box: ['a'], text: 5, marks: [{ t: 'constructor', pts: [[0, 0], [1, 1]] }, { t: 'zone', pts: [[0, 0], [1, 1]] }, { t: 'flow', c: 99, pts: [[-3, 0], [NaN, 1], [2, 0.5]] }, { t: 'label', pts: [[0, 0]] }] }] });
ok(x.steps[0].text === '' && x.steps[0].box.join() === '0,0,1,1', 'битый вырез и подпись исправлены');
ok(x.steps[0].marks.length === 1 && x.steps[0].marks[0].c === 0 && JSON.stringify(x.steps[0].marks[0].pts) === '[[0,0],[1,0.5]]', 'битые пометки отброшены, координаты в пределах страницы');
const doc = { kind: 'pdf', pages: ['Содержание\nПринцип действия ........ 3\nРис. 1 ......... 3\nМонтаж ........ 4\nРемонт ........ 5', 'Монтаж прибора', 'Принцип действия\nРисунок 1 — Схема', 'Принцип работы без рисунка'], ocrPlan: [] };
ok(P.candidates(doc).join() === '3,4', 'сначала принцип с рисунком, оглавление пропущено');
ok(P.candidates({ kind: 'pdf', pages: ['Монтаж'] }).length === 0, 'нет подходящих страниц — ничего не предлагается');
ok(P.candidates({ kind: 'image' }).join() === '1', 'фото — сама картинка');
for (const f of ['3d.html', 'js/model3d', 'js/vendor/three']) ok(!fs.existsSync(new URL(f, root)), 'нет ' + f);
const shell = read('sw.js').match(/var SHELL = \[([\s\S]*?)\];/)[1].match(/'[^']+'/g).map(s => s.slice(1, -1));
for (const f of shell) ok(f === './' || fs.existsSync(new URL(f, root)), 'sw.js: нет файла ' + f);
ok(shell.includes('js/princip.js') && read('tools/apk-www.sh').includes('js/princip.js') && read('index.html').includes('js/princip.js'), 'princip.js в sw.js, APK и index.html');
console.log(`${n - bad} из ${n}`); process.exit(bad ? 1 : 0);
