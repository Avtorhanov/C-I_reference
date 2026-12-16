/* 3D-модель по документу: хватает ли в документе данных, чтобы построить модель прибора на телефоне без сети.
 * Модель строится по шаблону формы (js/model3d/shablony/*.json) — здесь только решение «какой шаблон подходит»
 * и выборка чисел из текста документа со страницами. Чего в тексте нет, остаётся значением шаблона с пометкой
 * «не проверено» — ничего не досочиняется.
 * Шаблоны: датчик разности давлений и расходомер переменного перепада (pdt-koplanarnyj, первичный элемент — диафрагма,
 * стабилизирующая диафрагма или Annubar), ультразвуковой расходомер (rashodomer-uz), вихревой расходомер
 * (rashodomer-vihr), стационарный газоанализатор (gazoanalizator). Новый шаблон = новая запись в TEMPLATES.
 * Кнопка 3D есть у каждого документа: вид узнан — модель строится сразу (числа, которых нет, — «не проверено»),
 * не узнан — вид прибора выбирают вручную (analyze(doc, idШаблона)).
 * Готовые модели: встроенные (BUILTIN, файлы js/model3d/pribory/*.json) и созданные по документам — localStorage
 * «toir-3d-modeli» (массив описаний приборов в том же виде, что и файлы pribory). 3d.html?model=<id> открывает созданную.
 * Файл: js/model3d/analiz.js (обычный скрипт: window.Model3D). */
(function () {
  'use strict';
  const KEY = 'toir-3d-modeli';
  const BUILTIN = [{ id: 'rosemount-3051cd', name: 'Rosemount 3051CD', device: 'Rosemount 3051', kind: 'Датчик разности давлений', template: 'pdt-koplanarnyj', builtin: true }];

  const TEMPLATES = [{
    id: 'pdt-koplanarnyj', kind: 'Датчик разности давлений, расходомер переменного перепада', short: 'перепад давления',
    // признаки: разность или перепад давлений, DP, модели с «CD», «ДД», первичные элементы расходомеров перепада
    sure: /разност[иьей]\s+давлени|перепад[a-zа-яё0-9_]*\s+давлени|дифференциальн[a-zа-яё0-9_]*\s+давлени|differential\s+pressure|\d{3,4}\s?cd\b|\b3051\s?c?d\b|\b3051s?\s?_?cd|(?<![а-яё])дд(?![а-яё])|-дд(?![а-яё])|дифманометр|датчик[a-zа-яё0-9_]*\s+перепада|annubar|аннубар|осредняющ[a-zа-яё0-9_]+\s+напорн|расходомер[a-zа-яё0-9_]*\s+переменного\s+перепада/gi,
    hint: /\bdp\b|\bd\/p\b|импульсн[a-zа-яё0-9_]+\s+лини|клапанн[a-zа-яё0-9_]+\s+блок|сужающ[a-zа-яё0-9_]+\s+устройств|диафрагм/gi
  }, {
    id: 'rashodomer-uz', kind: 'Ультразвуковой расходомер', short: 'ультразвук',
    sure: /ультразвуков[a-zа-яё0-9_]*\s+расходомер|расходомер[a-zа-яё0-9_]*\s+ультразвуков|времени?\s+прохождени|ultrasonic\s+flow|transit[\s-]+time|акустическ[a-zа-яё0-9_]+\s+канал|акустическ[a-zа-яё0-9_]+\s+луч/gi,
    hint: /пьезоэлектрическ[a-zа-яё0-9_]+\s+преобразовател|\bufm\b|\bufs\b|\bufc\b|скорост[a-zа-яё0-9_]+\s+звука|ультразвук/gi
  }, {
    id: 'rashodomer-vihr', kind: 'Вихревой расходомер', short: 'вихри',
    sure: /вихрев[a-zа-яё0-9_]+\s+расходомер|вихрев[a-zа-яё0-9_]+\s+дорожк|дорожк[a-zа-яё0-9_]*\s+кармана|vortex|струхал|вихреобразовател|вихревого\s+генератор|тел[a-zа-яё0-9_]+\s+обтекания/gi,
    hint: /пьезо[a-zа-яё0-9_]*\s+зонд|чувствительн[a-zа-яё0-9_]+\s+зонд|частот[a-zа-яё0-9_]+\s+(срыва|разделени)|\bvfd\b|\bvfe\b|коэффициент[a-zа-яё0-9_]*\s+прибора/gi
  }, {
    id: 'gazoanalizator', kind: 'Газоанализатор стационарный', short: 'газ',
    sure: /газоанализатор|газосигнализатор|газоизмерительн|детектор[a-zа-яё0-9_]*\s+газа|gas\s+detector|%\s?нкпр|%\s?нпв|(?<![a-z])lel(?![a-z])|поверочн[a-zа-яё0-9_]+\s+газов[a-zа-яё0-9_]+\s+смес|(?<![а-яё])пгс(?![а-яё])/gi,
    hint: /пеллистор|термокаталит|инфракрасн[a-zа-яё0-9_]*\s+сенсор|электрохимическ|фотоионизац|огнепреградител|smart-сенсор|сенсор/gi
  }];
  const tplById = id => TEMPLATES.find(t => t.id === id) || null;

  const num = s => Number(String(s).replace(/\s/g, '').replace(',', '.'));
  const fmt = (v, d) => String(+v.toFixed(d == null ? 3 : d)).replace('.', ',');
  const UNITS = { 'кпа': ['кПа', 10], 'kpa': ['кПа', 10], 'мбар': ['мбар', 1], 'mbar': ['мбар', 1], 'бар': ['бар', 1000], 'bar': ['бар', 1000], 'мпа': ['МПа', 10000], 'mpa': ['МПа', 10000], 'па': ['Па', 0.01], 'pa': ['Па', 0.01], 'кгс/см2': ['кгс/см²', 980.665], 'кгс/см²': ['кгс/см²', 980.665], 'psi': ['psi', 68.9476], 'inh2o': ['inH2O', 2.4884], 'мм вод': ['мм вод. ст.', 0.0980665] };
  const UNIT_RE = '(кПа|kPa|мбар|mbar|МПа|MPa|бар|bar|Па|Pa|кгс\\/см[2²]|psi|inH2O|мм\\s?вод)';

  // текст документа по страницам: свой текст страницы + распознанный
  function pagesOf(doc) {
    const n = Math.max((doc.pages || []).length, (doc.ocr || []).length);
    const out = [];
    for (let i = 0; i < n; i++) out.push([(doc.pages || [])[i] || '', (doc.ocr || [])[i] || ''].join('\n').replace(/^## /gm, ''));
    return out;
  }
  const pageTag = (doc, i) => doc.kind === 'pdf' ? `с. ${i + 1}` : doc.kind === 'image' ? 'текст фото' : 'текст документа';
  // первая строка, где есть ключ и шаблон числа; → { m, i (страница), line }
  function findLine(pages, key, re) {
    for (let i = 0; i < pages.length; i++) {
      const lines = pages[i].split(/\n/);
      for (let k = 0; k < lines.length; k++) {
        if (!key.test(lines[k])) continue;
        // число — в той же строке, а если его там нет, то в следующей (перенос в таблице)
        const m = lines[k].match(re) || (lines[k] + ' ' + (lines[k + 1] || '')).match(re);
        if (m) return { m, i, line: lines[k].trim().slice(0, 140) };
      }
    }
    return null;
  }

  // какой шаблон подходит к документу; force — вид, выбранный вручную. ok — модель можно строить.
  const cache = new Map();
  function analyze(doc, force) {
    if (!doc || doc.kind === 'note') return null;
    const key = doc.id + '|' + (doc.changed || doc.added || 0) + '|' + (doc.ocrAt ? 1 : 0) + '|' + (force || '');
    if (cache.has(key)) return cache.get(key);
    const pages = pagesOf(doc), text = (doc.name + ' ' + (doc.device || '') + '\n' + pages.join('\n')).toLowerCase().replace(/ё/g, 'е');
    const noText = text.replace(/\s+/g, '').length < 40;
    let best = null;
    if (force) best = { t: tplById(force), score: 99, sure: 1 };
    else if (!noText) for (const t of TEMPLATES) {
      const sure = (text.match(t.sure) || []).length, hint = (text.match(t.hint) || []).length;
      const nameHit = t.sure.test((doc.name + ' ' + (doc.device || '')).toLowerCase().replace(/ё/g, 'е')); t.sure.lastIndex = 0;
      const score = sure * 2 + hint + (nameHit ? 8 : 0);
      if (!best || score > best.score) best = { t, score, sure, hint };
    }
    let res;
    if (!best || !best.t || best.score < 4 || !best.sure) res = { ok: false, doc, why: noText ? 'в документе нет текста — распознайте сканы или выберите вид прибора вручную' : 'вид прибора по тексту не узнан — выберите его вручную' };
    else {
      const found = EXTRACT[best.t.id](doc, pages, text);
      res = { ok: true, doc, template: best.t.id, kind: best.t.kind, found, manual: !!force, why: '' };
    }
    if (cache.size > 300) cache.clear();
    cache.set(key, res);
    return res;
  }
  const src = (doc, r) => `${pageTag(doc, r.i)}: «${r.line}»`;
  const findPage = (pages, re) => { for (let i = 0; i < pages.length; i++) { const m = pages[i].match(re); if (m) { const st = pages[i].lastIndexOf('\n', m.index) + 1, en = pages[i].indexOf('\n', m.index + m[0].length); return { i, m, line: pages[i].slice(st, en < 0 ? undefined : en).trim().replace(/\s+/g, ' ').slice(0, 140) }; } } return null; };

  /* ---------- ультразвуковой расходомер ---------- */
  function extractUz(doc, pages) {
    const f = {};
    let r = findPage(pages, /метод[a-zа-яё ]{0,30}времени\s+прохождени|разност[a-zа-яё]*\s+времени\s+прохождени|времени\s+прохождени/i); if (r) f.principle = { src: src(doc, r) };
    r = findPage(pages, /V\s*m\s*=\s*G\s*k|Gk\s*[×x*]/); if (r) f.formula = { src: pageTag(doc, r.i) };
    r = findPage(pages, /скорост[a-zа-яё]*\s+потока\s*(?:от\s*)?(\d+[.,]?\d*)\s*[-–…]\s*(\d+[.,]?\d*)\s*м\/с/i);
    if (r) { const a = num(r.m[1]), b = num(r.m[2]); if (a > 0 && b > a && b < 100) { f.vmin = { v: a, src: src(doc, r) }; f.vmax = { v: b, src: src(doc, r) }; } }
    r = findPage(pages, /постоянн[a-zа-яё]+\s+времени[\s\S]{0,220}?(\d+[.,]\d+)\s*(?:до|[-–…])\s*(\d+[.,]?\d*)\s*сек/i); if (r) f.tau = { min: num(r.m[1]), max: num(r.m[2]), src: src(doc, r) };
    const msg = (re, def) => { const q = findPage(pages, re); return q ? { v: q.m[0].replace(/\s+/g, ' ').trim(), src: src(doc, q) } : { v: def, src: '' }; };
    f.msg = { empty: msg(/ТРУБА\s+ПУСТА|EMPTY\s+PIPE/, 'пустая труба'), open: msg(/ОБРЫВ_СЕНС|OPEN\s+CIRC/, 'обрыв сенсора'), unrel: msg(/НЕДОСТОВЕРН|UNRELIABLE/, 'недостоверно'), over: msg(/РАСХОД\s*>\s*МАКС|FLOW\s*>\s*MAX/, 'расход больше максимума') };
    f.faults = {};
    r = findPage(pages, /ОБРЫВ_СЕНС|обрыв\s+сенсор/i); if (r) f.faults.sens_open = src(doc, r);
    r = findPage(pages, /ТРУБА\s+ПУСТА|не\s+полностью\s+заполнена/i); if (r) f.faults.empty = src(doc, r);
    r = findPage(pages, /пузырьк[a-zа-яё]*\s+газа|включени[a-zа-яё]*\s+газ/i); if (r) f.faults.gas = src(doc, r);
    return f;
  }
  /* ---------- вихревой расходомер ---------- */
  function extractVihr(doc, pages) {
    const f = {};
    let r = findPage(pages, /f\s*=\s*St\s*[×x*·]?\s*v\s*\/\s*d|струхал/i); if (r) f.principle = { src: pageTag(doc, r.i) };
    r = findPage(pages, /K\s*=\s*N\s*\/\s*Q/); if (r) f.kfac = { src: pageTag(doc, r.i) };
    r = findPage(pages, /St\s*=\s*(0[.,]\d+)/); if (r) f.St = { v: num(r.m[1]), src: src(doc, r) };
    const rng = {};
    for (const [k, re] of [['liq', /жидкост[a-zа-яё]*\s*[:：]?\s*(\d+[.,]?\d*)\s*[-–~]\s*(\d+[.,]?\d*)/i], ['gas', /газ[a-zа-яё]*\s*[:：]\s*(\d+[.,]?\d*)\s*[-–~]\s*(\d+[.,]?\d*)/i], ['steam', /пар[a-zа-яё]*\s*[:：]\s*(\d+[.,]?\d*)\s*[-–~]\s*(\d+[.,]?\d*)/i]]) {
      const q = findPage(pages, re); if (q) { const a = num(q.m[1]), b = num(q.m[2]); if (b > a && b < 200) { rng[k] = [a, b]; f.rangeSrc = src(doc, q); } }
    }
    if (Object.keys(rng).length) f.ranges = rng;
    r = findPage(pages, /демпфир[^\n]{0,60}?(\d+[.,]?\d*)\s*(?:с|сек)(?![а-яё])/i); if (r) f.tau = { v: num(r.m[1]), src: src(doc, r) };
    f.faults = {};
    r = findPage(pages, /зонд[^\n]{0,80}МОм|МОм[^\n]{0,80}зонд/i); if (r) f.faults.probe_r = src(doc, r);
    r = findPage(pages, /заедани/i); if (r) f.faults.stuck = src(doc, r);
    r = findPage(pages, /вибрац[a-zа-яё]*\s+труб/i); if (r) f.faults.vibration = src(doc, r);
    return f;
  }
  /* ---------- газоанализатор ---------- */
  function extractGaz(doc, pages, text) {
    const f = { sensors: [] };
    if (/инфракрасн|(?<![a-zа-я])ir(?![a-zа-я])/i.test(text)) f.sensors.push(0);
    if (/термокаталит|пеллистор|(?<![a-z])ct(?![a-z])|(?<![a-z])lel(?![a-z])/i.test(text)) f.sensors.push(1);
    if (/электрохим|(?<![a-z])ec(?![a-z])/i.test(text)) f.sensors.push(2);
    if (/фотоиониз|(?<![а-яё])фид(?![а-яё])|(?<![a-z])pid(?![a-z])|(?<![a-z])fd(?![a-z])/i.test(text)) f.sensors.push(3);
    // диапазон: самый широкий из «0 … X % НКПР/НПВ» (у прибора с разными сенсорами их несколько)
    let r = null;
    for (let i = 0; i < pages.length; i++) for (const m of pages[i].matchAll(/(?<![\d,.])0\s*(?:[-–…]|\.\.\.)\s*(\d+)\s*%\s*(НКПР|НПВ|LEL)/gi)) {
      const hi = num(m[1]); if (hi > 0 && hi <= 100 && (!r || hi > r.hi)) { const st = pages[i].lastIndexOf('\n', m.index) + 1, en = pages[i].indexOf('\n', m.index); r = { hi, unit: '% ' + m[2].toUpperCase().replace('LEL', 'НКПР'), src: `${pageTag(doc, i)}: «${pages[i].slice(st, en < 0 ? undefined : en).trim().replace(/\s+/g, ' ').slice(0, 140)}»` }; }
    }
    if (r) f.range = r;
    const al = [];
    r = findPage(pages, /порог[a-zа-яё]*\s*1[^\d\n]{0,25}(\d+[.,]?\d*)\s*%/i); if (r) al.push({ name: 'Порог 1', short: 'П1', v: num(r.m[1]), src: src(doc, r) });
    r = findPage(pages, /порог[a-zа-яё]*\s*2[^\d\n]{0,25}(\d+[.,]?\d*)\s*%/i); if (r) al.push({ name: 'Порог 2', short: 'П2', v: num(r.m[1]), src: src(doc, r) });
    if (!al.length) {
      r = findPage(pages, /(?:Тревога|Порог\s+тревоги)\s+A1\s+(\d+[.,]?\d*)\s*%/i); if (r) al.push({ name: 'Тревога A1', short: 'A1', v: num(r.m[1]), src: src(doc, r) });
      r = findPage(pages, /(?:Тревога|Порог\s+тревоги)\s+A2\s+(\d+[.,]?\d*)\s*%/i); if (r) al.push({ name: 'Тревога A2', short: 'A2', v: num(r.m[1]), src: src(doc, r) });
    }
    f.alarms = al.filter(a => a.v > 0 && a.v < 1000);
    // ток режима: в строке с ключевым словом — число с «мА» или без (в таблицах токов единица в заголовке)
    const cur = (re, ok) => {
      const k = '(?:' + re.source + ')';
      for (const rx of [new RegExp(k + '[^\\n]{0,50}?(\\d+[.,]\\d)\\s*мА', 'i'), new RegExp('(\\d+[.,]\\d)\\s*мА[^\\n]{0,40}' + k, 'i'), new RegExp(k + '\\s+(\\d+(?:[.,]\\d)?)(?![\\d,.])', 'i')]) {
        for (let i = 0; i < pages.length; i++) { const m = pages[i].match(rx); if (m) { const v = num(m[m.length - 1]); if (ok(v)) { const st = pages[i].lastIndexOf('\n', m.index) + 1, en = pages[i].indexOf('\n', m.index + m[0].length); return { v, src: `${pageTag(doc, i)}: «${pages[i].slice(st, en < 0 ? undefined : en).trim().replace(/\s+/g, ' ').slice(0, 140)}»` }; } } }
      }
      return null;
    };
    f.currents = { nosensor: cur(/нет\s+связи\s+с\s+сенсором|обрыв\s+датчика/, v => v > 0 && v < 4), over: cur(/превышени[a-zа-яё]*\s+диапазон[a-zа-яё]*/, v => v > 20 && v < 24) };
    f.t90 = {};
    r = findPage(pages, /T\s?0[,.]9|T90|время\s+установлени/i);
    if (r) {
      const pg = pages[r.i], seg = pg.slice(Math.max(0, r.m.index - 50), r.m.index + 500);
      for (const [k, re] of [[0, /\(?IR\)?[^\d\n]{0,40}?(\d+)\s*с/], [1, /\(?CT\)?[^\d\n]{0,40}?(\d+)\s*с/], [2, /\(?EC\)?[^\d\n]{0,40}?(\d+)\s*с/], [3, /\(?(?:FD|PID)\)?[^\d\n]{0,40}?(\d+)\s*с/]]) { const q = seg.match(re); if (q) f.t90[k] = { v: num(q[1]), src: `${pageTag(doc, r.i)}: «${q[0].replace(/\s+/g, ' ')}»` }; }
    }
    f.faults = {};
    r = findPage(pages, /фильтр[^\n]{0,80}(продут|забит|засор)|(продут|забит|засор)[^\n]{0,60}фильтр|очистк[a-zа-яё]*\s+металлокерамическ[a-zа-яё]*\s+фильтр/i); if (r) f.faults.filter = src(doc, r);
    r = findPage(pages, /обрыв\s+датчика|нет\s+связи\s+с\s+сенсором/i); if (r) f.faults.nosensor = src(doc, r);
    r = findPage(pages, /отравл|каталитическ[a-zа-яё]*\s+яд|силикон/i); if (r) f.faults.poison = src(doc, r);
    r = findPage(pages, /кислород[^\n]{0,60}12\s*(об|%)/i); if (r) f.faults.o2 = src(doc, r);
    r = findPage(pages, /T\s?0[,.]9\s+вне|дрейф[a-zа-яё]*\s+больше/i); if (r) f.faults.ec_old = src(doc, r);
    r = findPage(pages, /ламп[a-zа-яё]*\s+ФИД|чистк[a-zа-яё]*\s+ламп/i); if (r) f.faults.lamp = src(doc, r);
    return f;
  }
  const EXTRACT = { 'pdt-koplanarnyj': (d, p, t) => extract(d, p, t), 'rashodomer-uz': extractUz, 'rashodomer-vihr': extractVihr, 'gazoanalizator': extractGaz };

  // числа из текста документа со страницами
  function extract(doc, pages) {   // датчик разности давлений
    const f = {};
    // верхний предел измерений: «ВПИ», «верхний предел», «диапазон измерений … 0 … 250 кПа», URL
    let r = findLine(pages, /верхн[a-zа-яё0-9_]*\s+предел|(?<![а-яё])впи(?![а-яё])|\burl\b|диапазон[a-zа-яё0-9_]*\s+(измерени|перенастрой)|предел[a-zа-яё0-9_]*\s+измерени|range\s+limit|upper\s+range/i,
      new RegExp('(?:до|[–—\\-…]|\\.\\.\\.|to)\\s*(\\d[\\d\\s]*[.,]?\\d*)\\s*' + UNIT_RE, 'i'))
      || findLine(pages, /верхн[a-zа-яё0-9_]*\s+предел|(?<![а-яё])впи(?![а-яё])|\burl\b|предел[a-zа-яё0-9_]*\s+измерени/i, new RegExp('(\\d[\\d\\s]*[.,]?\\d*)\\s*' + UNIT_RE, 'i'));
    if (r) {
      const v = num(r.m[1]), u = UNITS[r.m[2].toLowerCase().replace(/\s/g, ' ').replace('см2', 'см2')] || UNITS[r.m[2].toLowerCase()];
      if (v > 0 && v < 1e6) f.url = { v, unit: u ? u[0] : r.m[2], src: `${pageTag(doc, r.i)}: «${r.line}»` };
    }
    // питание: «10,5 … 42,4 В», «от 12 до 36 В»
    r = findLine(pages, /питани|supply|напряжени[a-zа-яё0-9_]*\s+(питан|источник)/i, /(\d{1,2}[.,]?\d?)\s*(?:В\s*)?(?:…|\.\.\.|–|—|-|до)\s*(\d{2}[.,]?\d?)\s*(?:В|V|в(?![а-яё]))/);
    if (r) { const a = num(r.m[1]), b = num(r.m[2]); if (a >= 5 && a < b && b <= 60) f.supply = { min: a, max: b, src: `${pageTag(doc, r.i)}: «${r.line}»` }; }
    // сопротивление нагрузки: «Rmax = 43,5 × (U − 10,5)»
    r = findLine(pages, /[rр]\s*(max|макс|н)|сопротивлени[a-zа-яё0-9_]*\s+нагрузк|load/i, /(\d{2,3}[.,]\d+)\s*[×x*·]\s*\(\s*[UVН][a-zа-яё0-9_]*\s*[−–-]\s*(\d{1,2}[.,]?\d*)\s*\)/);
    if (r) f.rload = { k: num(r.m[1]), min: num(r.m[2]), src: `${pageTag(doc, r.i)}: «${r.line}»` };
    // аварийный сигнал: пара токов ниже 4 и выше 20 мА рядом со словами «авар», «alarm», «отказ», NAMUR
    const alarmKey = /авари|alarm|отказ|namur|fail|сигнализац[a-zа-яё0-9_]+\s+неисправ/i;
    for (let i = 0; i < pages.length && !f.alarm; i++) {
      const lines = pages[i].split('\n');
      for (let k = 0; k < lines.length && !f.alarm; k++) {
        if (!alarmKey.test(lines[k])) continue;
        const ln = lines.slice(k, k + 3).join(' ');
        const ns = (ln.match(/\d{1,2}[.,]\d{1,2}/g) || []).map(num);
        const lo = ns.find(x => x >= 3.4 && x <= 3.95), hi = ns.find(x => x >= 20.6 && x <= 23.5);
        if (lo && hi) f.alarm = { lo, hi, namur: /namur/i.test(ln) || (lo === 3.6 && hi === 22.5), src: `${pageTag(doc, i)}: «${lines[k].trim().slice(0, 140)}»` };
      }
    }
    // демпфирование: «0 … 60 с»
    r = findLine(pages, /демпфир|damping|постоянн[a-zа-яё0-9_]+\s+времени/i, /(\d{1,2}[.,]?\d*)\s*(?:с\s*)?(?:…|\.\.\.|–|—|-|до)\s*(\d{1,3}[.,]?\d*)\s*(?:с(?![а-яё])|сек|s\b)/i);
    if (r) { const a = num(r.m[1]), b = num(r.m[2]); if (a >= 0 && b > a && b <= 200) f.damping = { min: a, max: b, src: `${pageTag(doc, r.i)}: «${r.line}»` }; }
    // минимальная шкала
    r = findLine(pages, /минимальн[a-zа-яё0-9_]+\s+(шкал|диапазон|предел)|min[a-zа-яё0-9_]*\s+span/i, new RegExp('(\\d[\\d\\s]*[.,]?\\d*)\\s*' + UNIT_RE, 'i'));
    if (r && f.url) { const v = num(r.m[1]), u = UNITS[r.m[2].toLowerCase()]; const uu = UNITS[Object.keys(UNITS).find(k => UNITS[k][0] === f.url.unit)] || null; if (v > 0 && u && uu) { const vv = v * u[1] / uu[1]; if (vv < f.url.v) f.minSpan = { v: +vv.toPrecision(4), src: `${pageTag(doc, r.i)}: «${r.line}»` }; } }
    // присоединения: к процессу и кабельный ввод (резьба)
    const thread = /(\d\/\d\s?[–-]\s?\d{2}\s?NPT|M\s?20\s?[×x]\s?1[.,]5|G\s?1\/2|1\/2\s?NPT|1\/4\s?NPT)/i;
    r = findLine(pages, /процесс|process|технологическ[a-zа-яё0-9_]+\s+присоедин|фланц/i, thread); if (r) f.conn = { v: r.m[1].replace(/\s/g, ''), src: `${pageTag(doc, r.i)}` };
    r = findLine(pages, /кабел|conduit|электрическ[a-zа-яё0-9_]+\s+(ввод|подключ)|cable/i, thread); if (r) f.elec = { v: r.m[1].replace(/\s/g, ''), src: `${pageTag(doc, r.i)}` };
    // межосевое расстояние входов
    r = findLine(pages, /межосев|между\s+осями|center\s*-?\s*to\s*-?\s*center/i, /(\d{2,3}(?:[.,]\d)?)\s*мм/); if (r) { const v = num(r.m[1]); if (v >= 30 && v <= 90) f.A = { v, src: `${pageTag(doc, r.i)}` }; }
    // первичный элемент расходомера: Annubar, стабилизирующая диафрагма или обычная
    const all = pages.join('\n');
    // какой упоминается чаще (в каталоге бывают все три — тогда выбирайте во вкладке «Размеры»)
    const pes = [[0, /(?<!стабилизирующ[a-zа-яё]{0,4}\s)диафрагм|сужающ[a-zа-яё]+\s+устройств/gi], [1, /стабилизирующ[a-zа-яё]+\s+(?:измерительн[a-zа-яё]+\s+)?диафрагм|405C/gi], [2, /annubar|аннубар|осредняющ[a-zа-яё]+\s+напорн/gi]]
      .map(([v, re]) => [v, (all.match(re) || []).length, re]).sort((a, b) => b[1] - a[1]);
    if (pes[0][1] > 0) { const q = findPage(pages, new RegExp(pes[0][2].source, 'i')); f.pe = { v: pes[0][0], n: pes[0][1], src: q ? src(doc, q) : pageTag(doc, 0) }; }
    return f;
  }

  // что нашлось — короткими строками для интерфейса
  const PE = ['диафрагма', 'стабилизирующая диафрагма', 'Annubar'], SENS = ['ИК', 'термокаталитический', 'электрохимический', 'ФИД'];
  function summary(a) {
    if (!a || !a.found) return [];
    const f = a.found, out = [];
    if (a.template === 'pdt-koplanarnyj') {
      if (f.pe) out.push(`первичный элемент: ${PE[f.pe.v]}`);
      if (f.url) out.push(`ВПИ ${fmt(f.url.v)} ${f.url.unit}`);
      if (f.minSpan) out.push(`мин. шкала ${fmt(f.minSpan.v)} ${f.url.unit}`);
      if (f.supply) out.push(`питание ${fmt(f.supply.min)}–${fmt(f.supply.max)} В`);
      if (f.rload) out.push(`Rmax = ${fmt(f.rload.k)} × (U − ${fmt(f.rload.min)})`);
      if (f.alarm) out.push(`авария ${fmt(f.alarm.lo, 2)} / ${fmt(f.alarm.hi, 2)} мА`);
      if (f.damping) out.push(`демпфирование ${fmt(f.damping.min)}–${fmt(f.damping.max)} с`);
      if (f.conn) out.push(`присоединение ${f.conn.v}`);
      if (f.elec) out.push(`кабельный ввод ${f.elec.v}`);
      if (f.A) out.push(`межосевое ${fmt(f.A.v)} мм`);
    } else if (a.template === 'rashodomer-uz') {
      if (f.principle) out.push('принцип: время прохождения');
      if (f.formula) out.push('формула Vm');
      if (f.vmin) out.push(`скорость ${fmt(f.vmin.v)}–${fmt(f.vmax.v)} м/с`);
      if (f.tau) out.push(`пост. времени ${fmt(f.tau.min)}–${fmt(f.tau.max)} с`);
      const n = Object.keys(f.faults).length; if (n) out.push(`неисправностей из документа: ${n}`);
    } else if (a.template === 'rashodomer-vihr') {
      if (f.principle) out.push('принцип: f = St·v/d');
      if (f.kfac) out.push('K = N/Q');
      if (f.ranges) out.push('диапазоны скорости: ' + Object.entries(f.ranges).map(([k, r]) => `${{ liq: 'жидк.', gas: 'газ', steam: 'пар' }[k]} ${fmt(r[0])}–${fmt(r[1])}`).join(', ') + ' м/с');
      if (f.St) out.push(`St ${fmt(f.St.v, 2)}`);
      const n = Object.keys(f.faults).length; if (n) out.push(`неисправностей из документа: ${n}`);
    } else if (a.template === 'gazoanalizator') {
      if (f.sensors.length) out.push('сенсоры: ' + f.sensors.map(i => SENS[i]).join(', '));
      if (f.range) out.push(`диапазон 0–${fmt(f.range.hi)} ${f.range.unit}`);
      for (const x of f.alarms) out.push(`${x.name} ${fmt(x.v)} %`);
      if (f.currents.nosensor) out.push(`нет связи ${fmt(f.currents.nosensor.v, 1)} мА`);
      const t = Object.entries(f.t90); if (t.length) out.push('T0,9: ' + t.map(([k, v]) => `${SENS[k]} ${fmt(v.v)} с`).join(', '));
      const n = Object.keys(f.faults).length; if (n) out.push(`неисправностей из документа: ${n}`);
    }
    return out;
  }

  // описание прибора для 3d.html — в том же виде, что js/model3d/pribory/*.json
  const NV = 'не проверено — в тексте документа не найдено';
  function buildModel(a) {
    const d = a.doc, f = a.found, name = (d.device || d.name).trim();
    const base = {
      id: 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name, device: d.device || d.name, maker: '', template: a.template, card: '', doc: d.name, docId: d.id, created: Date.now(), user: true,
      about: `Создано в справочнике по документу «${d.name}»${a.manual ? ' (вид прибора выбран вручную)' : ''}. Числа — из текста документа со страницами (найдены автоматически — сверьте с документом); чего в тексте нет, помечено «не проверено». Размеры — шаблона, пока не введены вами.`,
      values: {}, faults: {}
    };
    for (const [k, v] of Object.entries(f.faults || {})) base.faults[k] = { doc: v };
    if (a.template === 'rashodomer-uz') return Object.assign(base, {
      isa: 'FT (предложение, в документе не указан)',
      signal: {
        principle: { src: f.principle ? 'Принцип — разность времени прохождения ультразвука по потоку и против потока, ' + f.principle.src : 'Принцип времени прохождения — по шаблону, в тексте документа не найден — не проверено' },
        formula: { src: f.formula ? 'формула из документа, ' + f.formula.src : 'формула общая для метода, в тексте не найдена — не проверено' },
        vmin: f.vmin ? { v: f.vmin.v, src: f.vmin.src } : { v: 0.5, src: 'нижняя скорость 0,5 м/с — ' + NV },
        vmax: f.vmax ? { v: f.vmax.v, src: f.vmax.src } : { v: 20, src: 'верхняя скорость 20 м/с — ' + NV },
        qmax: { v: 250, src: 'шкала 20 мА — задаёте вы (в документе — по настройке прибора), 250 м³/ч по умолчанию' },
        c0: { v: 1480, src: 'скорость звука 1480 м/с (вода) — не проверено, у своей среды другая' },
        tau: { v: f.tau ? Math.max(f.tau.min, 1) : 1, src: f.tau ? 'диапазон ' + f.tau.src : 'постоянная времени 1 с — ' + NV },
        msg: { empty: f.msg.empty.v, open: f.msg.open.v, unrel: f.msg.unrel.v, over: f.msg.over.v }
      }
    });
    if (a.template === 'rashodomer-vihr') return Object.assign(base, {
      isa: 'FT (предложение, в документе не указан)',
      signal: {
        principle: { src: f.principle ? 'f = St × v / d и K = N / Q — ' + f.principle.src : 'принцип по шаблону — в тексте не найден, не проверено' },
        St: f.St ? f.St : { v: 0.2, src: 'число Струхаля — постоянная прибора; в документе значение не приведено, 0,2 — типовое, не проверено' },
        ranges: f.ranges || { liq: [0.3, 7], gas: [3, 60] },
        rangeSrc: f.rangeSrc || 'диапазоны скорости — ' + NV,
        vmin: { v: (f.ranges && (f.ranges.liq || Object.values(f.ranges)[0])[0]) || 0.3 },
        vmax: { v: (f.ranges && (f.ranges.liq || Object.values(f.ranges)[0])[1]) || 7 },
        medium: f.ranges && f.ranges.liq ? 'liq' : f.ranges ? Object.keys(f.ranges)[0] : 'liq',
        tau: f.tau ? f.tau : { v: 1, src: 'демпфирование 1 с — ' + NV }
      }
    });
    if (a.template === 'gazoanalizator') {
      const sensorDef = f.sensors.length ? f.sensors[0] : 0;
      base.values.sensor = f.sensors.length ? { v: sensorDef, src: 'сенсоры в документе: ' + f.sensors.map(i => SENS[i]).join(', ') } : undefined;
      if (!base.values.sensor) delete base.values.sensor;
      const t90 = { def: { v: 30, src: 'время установления 30 с — ' + NV } };
      for (const [k, v] of Object.entries(f.t90)) t90[k] = v;
      return Object.assign(base, {
        isa: 'AT (предложение, в документе не указан)',
        signal: {
          sensorDef,
          range: f.range ? { hi: f.range.hi, unit: f.range.unit, src: f.range.src } : { hi: 100, unit: '% НКПР', src: 'диапазон 0–100 % НКПР — ' + NV },
          alarms: f.alarms,
          currents: {
            nosensor: f.currents.nosensor || { v: 3.6, src: 'ток неисправности 3,6 мА (NAMUR NE 43) — ' + NV },
            over: f.currents.over || { v: 20.5, src: 'ток выше диапазона 20,5 мА (NAMUR NE 43) — ' + NV }
          },
          t90
        }
      });
    }
    // датчик разности давлений / расходомер переменного перепада
    const NVt = 'не проверено — значение шаблона, в тексте документа не найдено';
    const url = f.url ? f.url.v : 100, unit = f.url ? f.url.unit : 'кПа';
    const sup = f.supply || { min: 12, max: 36 };
    const k = f.rload ? f.rload.k : +(1000 / 23).toFixed(1);
    const ref = f.supply ? f.supply.src.split(':')[0] : 'не проверено';
    const alarmSets = f.alarm ? { doc: { name: f.alarm.namur ? 'NAMUR' : 'Из документа', lo: f.alarm.lo, hi: f.alarm.hi } } : { namur: { name: 'NAMUR NE 43', lo: 3.6, hi: 21 } };
    if (f.A) base.values.A = { v: f.A.v, src: f.A.src };
    if (f.conn) base.values.conn = { v: f.conn.v, src: f.conn.src };
    if (f.elec) base.values.elec = { v: f.elec.v, src: f.elec.src };
    if (f.pe) base.values.pe = { v: f.pe.v, src: f.pe.src };
    return Object.assign(base, {
      isa: 'PDT (предложение, в документе не указан)',
      signal: {
        unit,
        url: { v: url, src: f.url ? f.url.src : `ВПИ ${url} ${unit} — ${NVt}; задайте НПИ и ВПИ своего прибора` },
        minSpan: f.minSpan ? { v: f.minSpan.v, src: f.minSpan.src } : { v: +(url / 100).toPrecision(3), src: 'минимальная шкала 1 % ВПИ — ' + NVt },
        lrv: { v: 0, src: 'настройка по умолчанию 4 мА = 0 — не проверено' },
        urv: { v: url, src: '20 мА = ВПИ — не проверено' },
        transfer: { v: 'lin', src: 'линейная или корень — выбираете вы' },
        damping: f.damping ? { v: Math.min(Math.max(f.damping.min, 0.5), f.damping.max), min: f.damping.min, max: f.damping.max, src: f.damping.src } : { v: 0.5, min: 0, max: 60, src: 'демпфирование 0,5 с — ' + NVt },
        alarm: { src: f.alarm ? f.alarm.src : 'уровни NAMUR NE 43 — ' + NVt, sets: alarmSets, set: Object.keys(alarmSets)[0], level: 'hi' },
        supply: { min: sup.min, max: sup.max, k, ref, hartMin: 250, src: `${f.supply ? 'питание ' + f.supply.src : 'питание 12–36 В — ' + NVt}; ${f.rload ? 'Rmax — ' + f.rload.src : 'Rmax = (U − Umin) / 23 мА — не проверено'}; для HART не менее 250 Ом — не проверено` },
        saturation: { src: 'уровни насыщения — не проверено' },
        static: { src: 'предел статического давления — не проверено' }
      }
    });
  }

  const store = {
    list() { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
    save(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch (e) { return false; } },
    get(id) { return store.list().find(m => m.id === id) || null; },
    add(m) { const l = store.list().filter(x => x.id !== m.id); l.push(m); return store.save(l); },
    remove(id) { store.save(store.list().filter(x => x.id !== id)); try { localStorage.removeItem('toir-3d-' + id); } catch (e) {} },
    byDoc(docId) { return store.list().find(m => m.docId === docId) || null }
  };

  window.Model3D = { BUILTIN, TEMPLATES, analyze, summary, buildModel, store, KEY, tplById };
})();
