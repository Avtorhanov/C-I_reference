#!/usr/bin/env node
/* Проверка поиска на наборе типовых вопросов.
   Запуск из корня репозитория:
     node tests/check.js                          синтетическая библиотека + tests/voprosy.json
     node tests/check.js --lib biblioteka.json    своя библиотека (выгрузка из poisk.html)
     node tests/check.js --q moi-voprosy.json     свой набор вопросов
     node tests/check.js --save itog.json         сохранить результат
     node tests/check.js --diff itog.json         сравнить с сохранённым: что стало лучше, что хуже
     node tests/check.js -v                       для промахов показать первые три места
   Словарь синонимов берётся из выгрузки, если он в ней есть, иначе стандартный; --syn файл.txt — свой.
   Файл: tests/check.js. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const flag = name => args.includes(name);

const enginePath = path.resolve(opt('--engine', path.join(ROOT, 'js/search/engine.js')));
const libPath = path.resolve(opt('--lib', path.join(__dirname, 'fixtures/sintetika.js')));
const qPath = path.resolve(opt('--q', path.join(__dirname, 'voprosy.json')));
const synPath = opt('--syn', null);
const verbose = flag('-v');

const S = require(enginePath);
const lib = /\.js$/.test(libPath) ? require(libPath) : JSON.parse(fs.readFileSync(libPath, 'utf8'));
const qset = JSON.parse(fs.readFileSync(qPath, 'utf8'));
const questions = Array.isArray(qset) ? qset : qset.voprosy;

const E = new S.Engine();
for (const d of lib.docs) E.addDoc(d);
const synText = synPath ? fs.readFileSync(synPath, 'utf8') : (lib.synonyms || S.DEFAULT_SYNONYMS);
E.setSynonyms(synText);

const low = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
const secOf = c => [c.title, c.sub].filter(Boolean).join(' › ');
// у распознанного текста заголовок бывает с ошибкой («Примые участки»): раздел засчитывается, если отличается
// не больше чем на одну букву на каждые восемь
function lev(a, b) { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }
function near(hay, needle) {
  if (hay.includes(needle)) return true;
  const max = Math.floor(needle.length / 8); if (!max) return false;
  for (let i = 0; i + needle.length - max <= hay.length; i++) for (let L = needle.length - max; L <= needle.length + max; L++) if (lev(hay.slice(i, i + L), needle) <= max) return true;
  return false;
}
function fits(c, ok) {
  const [d, s] = ok.split('|').map(x => low(x).trim());
  const has = (hay, n) => (c.ocr ? near(low(hay), n) : low(hay).includes(n));
  return (!d || low(c.docName).includes(d)) && (!s || has(secOf(c), s));
}

const rows = [];
for (const v of questions) {
  const r = E.search(v.q, 10);
  const rank = r.results.findIndex(x => v.ok.some(ok => fits(x.chunk, ok))) + 1;
  rows.push({
    q: v.q, tema: v.tema || '', rank,
    top: r.results.slice(0, 3).map(x => `${x.chunk.docName} › ${secOf(x.chunk) || 'начало'} [${x.cover}/${x.of}]`),
    ishu: r.groups.map(g => g.alts.join('/')).join(' + ') + (r.intents && r.intents.length ? '  · раздел: ' + r.intents.map(t => t.name).join(', ') : '')
  });
}

const mark = n => (n === 1 ? '✓' : n > 1 && n <= 3 ? '~' : '✗');
const pad = (s, n) => (s.length >= n ? s.slice(0, n - 1) + '…' : s + ' '.repeat(n - s.length));
console.log(`Движок: ${path.relative(ROOT, enginePath)} · библиотека: ${path.relative(ROOT, libPath)} (${lib.docs.length} док.) · вопросов: ${rows.length}\n`);
let tema = null;
for (const x of rows) {
  if (x.tema !== tema) { tema = x.tema; console.log(`— ${tema || 'без темы'}`); }
  const where = x.rank ? `${x.rank}-е место` : 'не найдено';
  console.log(`  ${mark(x.rank)} ${pad(x.q, 44)} ${where}`);
  if (verbose && x.rank !== 1) {
    console.log(`      ищу: ${x.ishu}`);
    x.top.forEach((t, i) => console.log(`      ${i + 1}. ${t}`));
  }
}

const sum = list => {
  const n = list.length, first = list.filter(x => x.rank === 1).length, top3 = list.filter(x => x.rank >= 1 && x.rank <= 3).length;
  return { n, first, top3, pct1: Math.round(100 * first / Math.max(1, n)), pct3: Math.round(100 * top3 / Math.max(1, n)) };
};
const all = sum(rows);
console.log(`\nИтого: первым ${all.first} из ${all.n} (${all.pct1} %), в первой тройке ${all.top3} из ${all.n} (${all.pct3} %)`);
const temas = [...new Set(rows.map(x => x.tema))];
if (temas.length > 1) for (const t of temas) { const s = sum(rows.filter(x => x.tema === t)); console.log(`  ${pad(t || 'без темы', 18)} первым ${s.first}/${s.n}, в тройке ${s.top3}/${s.n}`); }

const savePath = opt('--save', null);
if (savePath) { fs.writeFileSync(savePath, JSON.stringify(rows.map(({ q, tema, rank }) => ({ q, tema, rank })), null, 1)); console.log(`\nСохранено: ${savePath}`); }

const diffPath = opt('--diff', null);
if (diffPath) {
  const old = new Map(JSON.parse(fs.readFileSync(diffPath, 'utf8')).map(x => [x.q, x.rank]));
  const score = n => (n === 1 ? 3 : n > 1 && n <= 3 ? 2 : n ? 1 : 0);
  const better = [], worse = [];
  for (const x of rows) {
    if (!old.has(x.q)) continue;
    const o = old.get(x.q), a = score(x.rank), b = score(o);
    if (a > b || (a === b && x.rank && o && x.rank < o)) better.push(`${x.q}: ${o || '—'} → ${x.rank || '—'}`);
    else if (a < b || (a === b && x.rank && o && x.rank > o)) worse.push(`${x.q}: ${o || '—'} → ${x.rank || '—'}`);
  }
  console.log(`\nСравнение с ${diffPath}: лучше ${better.length}, хуже ${worse.length}`);
  better.forEach(s => console.log('  + ' + s));
  worse.forEach(s => console.log('  − ' + s));
}
