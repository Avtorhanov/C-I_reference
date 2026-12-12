#!/usr/bin/env node
/* Проверка поиска на наборе типовых вопросов.
   Запуск из корня репозитория:
     node tests/check.js                          синтетическая библиотека + tests/voprosy.json
     node tests/check.js --lib biblioteka.json    своя библиотека (выгрузка из poisk.html или tools/vygruzka.js)
     node tests/check.js --q moi-voprosy.json     свой набор вопросов
     node tests/check.js --save itog.json         сохранить результат
     node tests/check.js --diff itog.json         сравнить с сохранённым: что стало лучше, что хуже
     node tests/check.js -v                       для промахов (на любом уровне) показать первые три места
   Словарь синонимов берётся из выгрузки, если он в ней есть, иначе стандартный; --syn файл.txt — свой.
   Правильный ответ (ok, можно несколько) — «кусок имени файла | начало заголовка раздела | страница | начало абзаца».
   Три уровня точности, ранг на уровне — место первого результата, подходящего на этом уровне:
     раздел   — имя файла и заголовок совпали (как раньше; по нему строка «Итого», --save и --diff);
     страница — третья часть: ещё и chunk.pages включает эту страницу PDF (число, можно «12-13» — любая из);
     абзац    — четвёртая часть (4–8 слов): ещё и показанный отрывок (x.passage || x.snippet, без HTML) содержит
                начало абзаца; регистр, ё/е, пробелы, переносы, кавычки и тире не важны, ошибки распознавания
                прощаются (одна буква на восемь, как у заголовков распознанного текста).
   Наборы без третьей и четвёртой частей считаются, как раньше; итоги по странице и абзацу печатаются отдельными
   строками ниже «Итого» и попадают в --save (rankStr, rankAbz), если в наборе есть такие части.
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
// номер раздела с точкой и без («7.1.7. Монтаж» = «7.1.7 Монтаж») сравнивается одинаково
const lowSec = s => low(s).replace(/(\d)\.(?=\s|$)/g, '$1');
const secOf = c => [c.title, c.sub].filter(Boolean).join(' › ');
// ключ файла сверяется с именем документа и с ним же с расширением («преобразователи давления.pdf» не совпадает
// с «Преобразователи давления Rosemount»); раздел ok засчитывается и по разделу, в котором лежит подраздел (parent)
const docKey = c => low(c.docName) + (c.kind === 'pdf' && !/\.pdf$/i.test(c.docName) ? '.pdf' : '');
// у распознанного текста заголовок бывает с ошибкой («Примые участки»): раздел засчитывается, если отличается
// не больше чем на одну букву на каждые восемь
function lev(a, b) { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }
function near(hay, needle) {
  if (hay.includes(needle)) return true;
  const max = Math.floor(needle.length / 8); if (!max) return false;
  for (let i = 0; i + needle.length - max <= hay.length; i++) for (let L = needle.length - max; L <= needle.length + max; L++) if (lev(hay.slice(i, i + L), needle) <= max) return true;
  return false;
}
// нормализация отрывка и начала абзаца: регистр, ё/е, переносы, мягкий перенос, кавычки, тире, пробелы
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', laquo: '«', raquo: '»', mdash: '—', ndash: '–' };
const plain = h => String(h || '').replace(/<[^>]*>/g, '').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m));
const normP = s => low(s).replace(/­/g, '').replace(/(\p{L})-\s*\n\s*(\p{L})/gu, '$1$2').replace(/[«»„“”"'‘’`]/g, '').replace(/[‐‑‒–—−]/g, '-').replace(/\s*-\s*/g, '-').replace(/…/g, ' ').replace(/\s+/g, ' ').trim();
// ok → части: d — файл, s — раздел, pg — страницы (или null), abz — начало абзаца (или null)
const parseOk = ok => {
  const [d, s, p, a] = ok.split('|').map(x => (x === undefined ? '' : x.trim()));
  let pg = null;
  if (p) { const m = p.match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/); if (!m) throw new Error(`Страница в ok не число: «${ok}»`); pg = []; for (let i = +m[1]; i <= +(m[2] || m[1]); i++) pg.push(i); }
  return { d: low(d), s: low(s), pg, abz: a ? normP(a) : null };
};
// совпадение результата x с ok по уровням. Файл должен совпасть всегда. sec — раздел (как раньше); str — страница:
// страницы фрагмента включают страницу ok (раздел не важен); abz — ещё и показанный отрывок содержит начало абзаца
function match(x, o) {
  const c = x.chunk, has = (hay, n) => (c.ocr ? near(lowSec(hay), lowSec(n)) : lowSec(hay).includes(lowSec(n)));
  if (o.d && !docKey(c).includes(o.d)) return { sec: false, str: false, abz: false };
  const sec = !o.s || has(secOf(c), o.s) || !!(c.parent && has(c.parent + ' › ' + secOf(c), o.s));
  const str = !!o.pg && (c.pages || []).some(p => o.pg.includes(p));
  const abz = str && !!o.abz && near(normP(plain(x.passage || x.snippet)), o.abz);
  return { sec, str, abz };
}
// прежний вид для кода ниже: 3 — абзац, 2 — страница, 1 — раздел (каждый уровень считается сам по себе через rankAt)
function level(x, o) { const m = match(x, o); return { 1: m.sec, 2: m.str, 3: m.abz }; }

const rows = [];
for (const v of questions) {
  const r = E.search(v.q, 10), oks = v.ok.map(parseOk);
  const hasStr = oks.some(o => o.pg), hasAbz = oks.some(o => o.pg && o.abz);
  const lv = r.results.map(x => oks.map(o => level(x, o)));
  const rankAt = L => lv.findIndex(ms => ms.some(m => m[L])) + 1;
  rows.push({
    q: v.q, tema: v.tema || '', rank: rankAt(1),
    ...(hasStr ? { rankStr: rankAt(2) } : {}), ...(hasAbz ? { rankAbz: rankAt(3) } : {}),
    top: r.results.slice(0, 3).map(x => `${x.chunk.docName} › ${secOf(x.chunk) || 'начало'} [${x.cover}/${x.of}]`),
    top2: r.results.slice(0, 3).map(x => {
      const pg = x.chunk.pages || [], ps = pg.length ? 'с. ' + (pg.length > 1 ? pg[0] + '–' + pg[pg.length - 1] : pg[0]) : 'без стр.';
      const t = plain(x.passage || x.snippet).replace(/\s+/g, ' ').trim();
      return `${x.chunk.docName} › ${secOf(x.chunk) || 'начало'} [${x.cover}/${x.of}] · ${ps}\n         «${t.length > 80 ? t.slice(0, 79) + '…' : t}»`;
    }),
    ishu: r.groups.map(g => g.alts.join('/')).join(' + ') + (r.intents && r.intents.length ? '  · раздел: ' + r.intents.map(t => t.name).join(', ') : '')
  });
}
const anyStr = rows.some(x => 'rankStr' in x), anyAbz = rows.some(x => 'rankAbz' in x);

const mark = n => (n === 1 ? '✓' : n > 1 && n <= 3 ? '~' : '✗');
const pad = (s, n) => (s.length >= n ? s.slice(0, n - 1) + '…' : s + ' '.repeat(n - s.length));
console.log(`Движок: ${path.relative(ROOT, enginePath)} · библиотека: ${path.relative(ROOT, libPath)} (${lib.docs.length} док.) · вопросов: ${rows.length}\n`);
let tema = null;
for (const x of rows) {
  if (x.tema !== tema) { tema = x.tema; console.log(`— ${tema || 'без темы'}`); }
  const where = x.rank ? `${x.rank}-е место` : 'не найдено';
  const lvl = (k, nm) => (k in x ? ` · ${nm} ${x[k] ? x[k] + '-е' : '✗'}` : '');
  console.log(`  ${mark(x.rank)} ${pad(x.q, 44)} ${where}${lvl('rankStr', 'стр.')}${lvl('rankAbz', 'абз.')}`);
  const miss = x.rank !== 1 || ('rankStr' in x && x.rankStr !== 1) || ('rankAbz' in x && x.rankAbz !== 1);
  if (verbose && miss) {
    console.log(`      ищу: ${x.ishu}`);
    (anyStr ? x.top2 : x.top).forEach((t, i) => console.log(`      ${i + 1}. ${t}`));
  }
}

const sum = (list, k = 'rank') => {
  list = list.filter(x => k in x);
  const n = list.length, first = list.filter(x => x[k] === 1).length, top3 = list.filter(x => x[k] >= 1 && x[k] <= 3).length;
  return { n, first, top3, pct1: Math.round(100 * first / Math.max(1, n)), pct3: Math.round(100 * top3 / Math.max(1, n)) };
};
const all = sum(rows);
console.log(`\nИтого: первым ${all.first} из ${all.n} (${all.pct1} %), в первой тройке ${all.top3} из ${all.n} (${all.pct3} %)`);
const temas = [...new Set(rows.map(x => x.tema))];
if (temas.length > 1) for (const t of temas) { const s = sum(rows.filter(x => x.tema === t)); console.log(`  ${pad(t || 'без темы', 18)} первым ${s.first}/${s.n}, в тройке ${s.top3}/${s.n}`); }
for (const [k, nm] of [['rankStr', 'страница'], ['rankAbz', 'абзац']]) {
  if (!rows.some(x => k in x)) continue;
  const s = sum(rows, k);
  console.log(`Уровень «${nm}»: первым ${s.first} из ${s.n} (${s.pct1} %), в первой тройке ${s.top3} из ${s.n} (${s.pct3} %)`);
  if (temas.length > 1) for (const t of temas) { const z = sum(rows.filter(x => x.tema === t), k); if (z.n) console.log(`  ${pad(t || 'без темы', 18)} первым ${z.first}/${z.n}, в тройке ${z.top3}/${z.n}`); }
}

const savePath = opt('--save', null);
if (savePath) { fs.writeFileSync(savePath, JSON.stringify(rows.map(({ q, tema, rank, rankStr, rankAbz }) => ({ q, tema, rank, ...(rankStr !== undefined ? { rankStr } : {}), ...(rankAbz !== undefined ? { rankAbz } : {}) })), null, 1)); console.log(`\nСохранено: ${savePath}`); }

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
