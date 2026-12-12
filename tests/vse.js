#!/usr/bin/env node
/* Все проверки поиска одной командой: по строке итогов на набор и что изменилось против эталона.
   Запуск из корня репозитория:
     node tests/vse.js            прогнать все наборы и сравнить с tests/itog/ (эталон в репозитории)
     node tests/vse.js --save     прогнать и записать результат как новый эталон (после принятой правки)
     node tests/vse.js -v         показать подробный вывод check.js по наборам, где что-то изменилось
   Наборы по реальным руководствам (газоанализаторы ЭРИС и АТОМ, «Библиотека ТОиР») идут, только если
   выгрузка лежит в tests/vygruzki/ (папка в .gitignore: руководств и выгрузок в репозитории нет).
   Выгрузку делает tools/vygruzka.js; нет файла — набор пропускается с пометкой.
   FNIRSI сюда не входит: его руководства нет и во «Вторичке».
   Файл: tests/vse.js. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ITOG = path.join(__dirname, 'itog');
const save = process.argv.includes('--save');
const verbose = process.argv.includes('-v');

// имя · библиотека · вопросы
const SETS = [
  ['osnovnoj',              'tests/fixtures/sintetika.js',       'tests/voprosy.json'],
  ['kontrol',               'tests/fixtures/sintetika.js',       'tests/voprosy-kontrol.json'],
  ['obekt',                 'tests/fixtures/obekt.js',           'tests/voprosy-obekt.json'],
  ['obekt-kontrol',         'tests/fixtures/obekt.js',           'tests/voprosy-obekt-kontrol.json'],
  ['skan-osnovnoj',         'tests/fixtures/obekt-ocr-skan.json', 'tests/voprosy.json'],
  ['skan-obekt',            'tests/fixtures/obekt-ocr-skan.json', 'tests/voprosy-obekt.json'],
  ['skan-obekt-kontrol',    'tests/fixtures/obekt-ocr-skan.json', 'tests/voprosy-obekt-kontrol.json'],
  ['foto-osnovnoj',         'tests/fixtures/obekt-ocr-foto.json', 'tests/voprosy.json'],
  ['foto-obekt',            'tests/fixtures/obekt-ocr-foto.json', 'tests/voprosy-obekt.json'],
  ['foto-obekt-kontrol',    'tests/fixtures/obekt-ocr-foto.json', 'tests/voprosy-obekt-kontrol.json'],
  // по выгрузкам реальных руководств, если они есть в tests/vygruzki/
  ['gaz',                   'tests/vygruzki/vtorichka.json',     'tests/voprosy-gazoanalizatory.json'],
  ['gaz-kontrol',           'tests/vygruzki/vtorichka.json',     'tests/voprosy-gazoanalizatory-kontrol.json'],
  ['toir',                  'tests/vygruzki/biblioteka.json',    'tests/voprosy-biblioteka-toir.json'],
  ['toir-kontrol',          'tests/vygruzki/biblioteka.json',    'tests/voprosy-biblioteka-toir-kontrol.json'],
];

if (save) fs.mkdirSync(ITOG, { recursive: true });
let totalBetter = 0, totalWorse = 0;
for (const [name, lib, q] of SETS) {
  if (!fs.existsSync(path.join(ROOT, lib))) { console.log(`${name.padEnd(20)} пропущен: нет ${lib}`); continue; }
  const base = path.join(ITOG, name + '.json');
  const args = [path.join(__dirname, 'check.js'), '--lib', lib, '--q', q];
  if (save) args.push('--save', base);
  else if (fs.existsSync(base)) args.push('--diff', base);
  const out = execFileSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' });
  const itog = (out.match(/Итого: первым (\d+) из (\d+) \((\d+) %\), в первой тройке (\d+)/) || []);
  const diff = out.match(/лучше (\d+), хуже (\d+)/);
  const b = diff ? +diff[1] : 0, w = diff ? +diff[2] : 0;
  totalBetter += b; totalWorse += w;
  const line = `${name.padEnd(20)} первым ${itog[1]}/${itog[2]} (${itog[3]} %), в тройке ${itog[4]}/${itog[2]}`;
  console.log(diff ? `${line}   лучше ${b}, хуже ${w}` : line);
  if (diff && (b || w)) {
    const tail = out.slice(out.indexOf('\nСравнение')).split('\n').filter(s => /^\s+[+−]/.test(s));
    tail.forEach(s => console.log('   ' + s.trim()));
    if (verbose) console.log(out);
  }
}
if (save) console.log(`\nЭталон записан в tests/itog/ — закоммитить вместе с правкой.`);
else console.log(`\nВсего против эталона: лучше ${totalBetter}, хуже ${totalWorse}`);
process.exitCode = totalWorse ? 1 : 0;
