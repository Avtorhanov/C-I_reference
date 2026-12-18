/* 3D-модель по документу: какой прибор описан, какая у него конструкция и какие числа есть в тексте — со страницами.
 * Модель строится на телефоне без сети по шаблону формы (js/model3d/shablony/*.json); здесь:
 *  - вид прибора: признаки с весами — в названии документа (сильнее всего), на первых трёх страницах, во всём тексте.
 *    Общие слова («сенсор», «датчик») вид не решают. Если по тексту это прибор, для которого шаблона пока нет
 *    (позиционер, уровнемер, датчик температуры…), так и сказано — модель не подменяется чужой;
 *  - конструкция (cons): признаки из текста — исполнение, корпус, число лучей, расположение путей, строки дисплея,
 *    клавиши, кабельные вводы, проушины, присоединение… Каждое значение — со страницей и строкой-источником;
 *    в 3D они стоят на вкладке «Размеры» в блоке «Конструкция по документу»;
 *  - подписи к рисункам (docParts): «1 Крышка клеммного отсека», «2 Дисплей» — с рисунков устройства; 3d.html по ним
 *    называет детали модели (docKey в шаблоне) и показывает, чего на модели нет;
 *  - picPages: страницы с рисунками устройства — справочник берёт с них картинки (js/biblioteka.js docPictures);
 *  - изготовитель и модель — на табличку модели.
 * Чего в тексте нет, остаётся значением шаблона с пометкой «не проверено» — ничего не досочиняется.
 * Шаблоны: датчик разности давлений и расходомер переменного перепада (pdt-koplanarnyj), датчик давления
 * (datchik-davleniya), ультразвуковой (rashodomer-uz), вихревой (rashodomer-vihr) и тепловой (rashodomer-termo)
 * расходомеры, стационарный газоанализатор (gazoanalizator), термопреобразователь ТС/ТП в гильзе (termopreobrazovatel), регулирующий клапан с МИМ и позиционером (klapan-pozicioner), показывающий манометр (manometr).
 * Новый шаблон = запись в TEMPLATES + EXTRACT.
 * VERSION растёт при изменении разбора: модель старой версии справочник пересобирает по документу при открытии.
 * Готовые модели: встроенные (BUILTIN, js/model3d/pribory/*.json) и созданные по документам — localStorage
 * «toir-3d-modeli». 3d.html?model=<id> открывает созданную.
 * Файл: js/model3d/analiz.js (обычный скрипт: window.Model3D). */
(function () {
  'use strict';
  const KEY = 'toir-3d-modeli', VERSION = 4;   // Разбор таблиц, английских единиц и обновлений OCR
  const BUILTIN = [{ id: 'rosemount-3051cd', name: 'Rosemount 3051CD', device: 'Rosemount 3051', kind: 'Датчик разности давлений', template: 'pdt-koplanarnyj', builtin: true }];
  const W = '[a-zа-яё0-9_]';   // буква слова (без \w: у кириллицы \w не работает)

  const TEMPLATES = [{
    id: 'pdt-koplanarnyj', kind: 'Датчик разности давлений, расходомер переменного перепада', short: 'перепад давления',
    sure: new RegExp(`разност[иьей]\\s+давлени|перепад${W}*\\s+давлени|дифференциальн${W}*\\s+давлени|differential\\s+pressure|\\d{3,4}\\s?cd\\b|\\b3051\\s?c?d\\b|\\b3051s?\\s?_?cd|(?<![а-яё])дд(?![а-яё])|-дд(?![а-яё])|дифманометр|датчик${W}*\\s+перепада|annubar|аннубар|осредняющ${W}+\\s+напорн|расходомер${W}*\\s+переменного\\s+перепада`, 'gi'),
    hint: new RegExp(`\\bdp\\b|\\bd\\/p\\b|импульсн${W}+\\s+лини|клапанн${W}+\\s+блок|сужающ${W}+\\s+устройств`, 'gi')
  }, {
    id: 'datchik-davleniya', kind: 'Датчик давления', short: 'давление',
    sure: new RegExp(`датчик${W}*\\s+(?:избыточного\\s+|абсолютного\\s+)?давлени|преобразовател${W}*\\s+давлени|избыточн${W}*\\s+давлени|абсолютн${W}*\\s+давлени|pressure\\s+transmitter|gauge\\s+pressure|\\b3051\\s?t[ga]?\\b|\\b150\\s?t[ga]\\b|(?<![а-яё])д[иа](?![а-яё])|манометр${W}*\\s+(?:цифров|электрон)`, 'gi'),
    hint: new RegExp(`тензорезист|тензопреобразовател|мембран${W}*\\s+разделител|штуцер|разделительн${W}+\\s+мембран`, 'gi')
  }, {
    id: 'rashodomer-uz', kind: 'Ультразвуковой расходомер', short: 'ультразвук',
    sure: new RegExp(`ультразвуков${W}*\\s+расходомер|расходомер${W}*\\s+ультразвуков|времени?\\s+прохождени|ultrasonic\\s+flow|transit[\\s-]+time|акустическ${W}+\\s+(?:канал|луч|пут)|ультразвуков${W}+\\s+луч`, 'gi'),
    hint: new RegExp(`пьезоэлектрическ${W}+\\s+преобразовател|\\bufm\\b|\\bufs\\b|\\bufc\\b|скорост${W}+\\s+звука`, 'gi')
  }, {
    id: 'rashodomer-vihr', kind: 'Вихревой расходомер', short: 'вихри',
    sure: new RegExp(`вихрев${W}+\\s+расходомер|вихрев${W}+\\s+дорожк|дорожк${W}*\\s+кармана|vortex|струхал|вихреобразовател|вихревого\\s+генератор|тел${W}+\\s+обтекания`, 'gi'),
    hint: new RegExp(`пьезо${W}*\\s+зонд|чувствительн${W}+\\s+зонд|частот${W}+\\s+(?:срыва|разделени)|\\bvfd\\b|\\bvfe\\b|коэффициент${W}*\\s+прибора`, 'gi')
  }, {
    id: 'rashodomer-termo', kind: 'Тепловой (термомассовый) расходомер газа', short: 'тепло',
    sure: new RegExp(`термально[\\s-]*массов|термомассов|теплов${W}*\\s+массов|термическ${W}*\\s+дисперс|thermal\\s+(?:mass|dispersion)|t-mass|калориметрическ${W}*\\s+расходомер|термоанемометр`, 'gi'),
    hint: new RegExp(`глубин${W}*\\s+врезки|врезн${W}*\\s+датчик|массов${W}*\\s+расход${W}*\\s+газ`, 'gi')
  }, {
    id: 'gazoanalizator', kind: 'Газоанализатор стационарный', short: 'газ',
    sure: new RegExp(`газоанализатор|газосигнализатор|газоизмерительн|детектор${W}*\\s+газа|gas\\s+detector|%\\s?нкпр|%\\s?нпв|(?<![a-z])lel(?![a-z])|поверочн${W}+\\s+газов${W}+\\s+смес|(?<![а-яё])пгс(?![а-яё])`, 'gi'),
    hint: new RegExp(`пеллистор|термокаталит|инфракрасн${W}*\\s+сенсор|электрохимическ${W}*\\s+(?:сенсор|ячейк)|фотоионизац|огнепреградител|smart-сенсор`, 'gi')
  }, {
    // термопреобразователь в гильзе: ТС, ТП, преобразователь температуры (Rosemount 644). «Тепловой расходомер», «t-mass» — не здесь
    id: 'termopreobrazovatel', kind: 'Термопреобразователь (ТС, ТП) в защитной гильзе', short: 'температура',
    sure: new RegExp(`термопреобразовател|термосопротивлен|термометр${W}*\\s+сопротивлени|термопар|термоэлектрическ${W}*\\s+преобразовател|(?<![а-яё])тс[пм](?![а-яё])|(?<![а-яё])тх[ак](?![а-яё])|(?<![a-z])pt\\s?100|защитн${W}*\\s+гильз|rosemount\\s*(?:644|248|3144)|\\b644[hr]\\b|temperature\\s+(?:transmitter|sensor)|thermocouple|(?<![a-z])rtd(?![a-z])|датчик${W}*\\s+температур|преобразовател${W}*\\s+температур`, 'gi'),
    hint: new RegExp(`холодн${W}*\\s+спа|компенсац${W}*\\s+холодн|(?<![а-яё])нсх(?![а-яё])|класс${W}*\\s+допуска|длин${W}*\\s+погружени|монтажн${W}*\\s+длин|клеммн${W}*\\s+головк|соединительн${W}*\\s+головк|(?:2|3|4)\\s*-?\\s*проводн`, 'gi')
  }, {
    // регулирующий клапан с МИМ и позиционером (18.12): прежде такие документы были «позиционер — шаблона пока нет» (OTHER)
    id: 'klapan-pozicioner', kind: 'Регулирующий клапан с МИМ и позиционером', short: 'клапан',
    sure: new RegExp(`позиционер|positioner|fieldvue|dvc\\s?6\\d{3}|контроллер${W}*\\s+клапан|регулирующ${W}*\\s+клапан|клапан${W}*\\s+регулирующ|control\\s+valve|исполнительн${W}*\\s+механизм|мембранн${W}*\\s+(?:исполнительн|привод)|(?<![0-9])373[01][\\s_-]?3(?![0-9])|(?<![a-z0-9])ts\\s?[68]00(?![0-9])`, 'gi'),
    hint: new RegExp(`ход${W}*\\s+штока|давлени${W}*\\s+питания|возду${W}*\\s+питания|i\\/p|пневмоусилител|сопл${W}*[\\s-]+заслонк|air\\s+to\\s+(?:open|close)|рычаг${W}*\\s+обратн|инициализац|tissin|samson`, 'gi')
  }, {
    // показывающий манометр (трубка Бурдона, сильфон): «манометр» — кроме цифрового и электронного (датчик давления),
    // дифманометра и дифференциального (перепадчик), образцового и грузопоршневого (средства поверки в чужих РЭ) и
    // манометрического термометра
    id: 'manometr', kind: 'Показывающий манометр', short: 'стрелка',
    sure: new RegExp(`(?<!диф|дифференциальн${W}*\\s|цифров${W}*\\s|электронн${W}*\\s|образцов${W}*\\s|эталонн${W}*\\s|контрольн${W}*\\s|грузопоршнев${W}*\\s)манометр(?!ическ)(?!${W}*\\s+(?:цифров|электрон|дифференц))|мановакуумметр|тягонапоромер|(?<![а-яё])напоромер|(?<![а-яё])тягомер|трубк${W}*\\s+бурдона|трубчат${W}*\\s+пружин|сильфонн${W}*\\s+манометр|pressure\\s+gauge|bourdon`, 'gi'),
    hint: new RegExp(`циферблат|показывающ|стрелк${W}*\\s+(?:прибор|манометр)|класс${W}*\\s+точности|сильфон|зубчат${W}*\\s+сектор|трибк|(?<![а-яё])мп(?![а-яё])\\d|(?<![а-яё])дм\\s?\\d{4}`, 'gi')
  }];
  // приборы, для которых шаблона формы пока нет: узнаём, чтобы не подсунуть чужую модель
  const OTHER = [
    ['вибростенд', /вибростенд|тик\s*[-–]\s*вв|vibration\s+calibrator/gi],
    ['позиционер', new RegExp(`позиционер|positioner|fieldvue|dvc\\s?6\\d{3}`, 'gi')],
    ['уровнемер', new RegExp(`уровнемер|level\\s+transmitter|радарн${W}*\\s+(?:уровнемер|преобразовател)|волноводн|guided\\s+wave|преобразовател${W}*\\s+уровня`, 'gi')],
    ['сигнализатор уровня', new RegExp(`сигнализатор${W}*\\s+уровня|level\\s+switch|вибрационн${W}*\\s+сигнализатор`, 'gi')],
    ['датчик температуры', new RegExp(`датчик${W}*\\s+температур|преобразовател${W}*\\s+температур|термопреобразовател|temperature\\s+transmitter`, 'gi')],
    ['кориолисовый расходомер', new RegExp(`кориолис|coriolis`, 'gi')],
    ['ротаметр (расходомер переменного сечения)', new RegExp(`ротаметр|переменн${W}*\\s+(?:сечени|площад)|variable[\\s-]+area`, 'gi')],
    ['электромагнитный расходомер', new RegExp(`электромагнитн${W}*\\s+расходомер|магнитоиндукционн|electromagnetic\\s+flow`, 'gi')],
    ['аспирационный пожарный извещатель', new RegExp(`аспирационн|извещател${W}*\\s+пожарн|aspirating|smoke\\s+detect`, 'gi')],
    ['коммуникатор', new RegExp(`коммуникатор|communicator`, 'gi')],
    ['калибратор', new RegExp(`калибратор|calibrator`, 'gi')]
  ];
  const tplById = id => TEMPLATES.find(t => t.id === id) || null;

  const num = s => Number(String(s).replace(/\s/g, '').replace(',', '.'));
  const fmt = (v, d) => String(+v.toFixed(d == null ? 3 : d)).replace('.', ',');
  const low = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
  const UNITS = { 'кпа': ['кПа', 10], 'kpa': ['кПа', 10], 'мбар': ['мбар', 1], 'mbar': ['мбар', 1], 'бар': ['бар', 1000], 'bar': ['бар', 1000], 'мпа': ['МПа', 10000], 'mpa': ['МПа', 10000], 'па': ['Па', 0.01], 'pa': ['Па', 0.01], 'кгс/см2': ['кгс/см²', 980.665], 'кгс/см²': ['кгс/см²', 980.665], 'psi': ['psi', 68.9476], 'inh2o': ['inH2O', 2.4884], 'мм вод': ['мм вод. ст.', 0.0980665] };
  const UNIT_RE = '(кПа|kPa|мбар|mbar|МПа|MPa|бар|bar|Па|Pa|кгс\\/см[2²]|psi|inH2O|мм\\s?вод)';

  // текст документа по страницам: свой текст страницы + распознанный
  function pagesOf(doc) {
    const n = Math.max((doc.pages || []).length, (doc.ocr || []).length);
    const out = [];
    for (let i = 0; i < n; i++) out.push([(doc.pages || [])[i] || '', (doc.ocr || [])[i] || ''].join('\n').replace(/^## /gm, ''));
    return out;
  }
  // строка оглавления: «12.1 Метод измерения … 52», «2.6 Маркировка . . . . 7» — источником не годится
  const TOCL = /(?:\.\s?){4,}\s*\d{1,3}\s*$|…{2,}\s*\d{1,3}\s*$/, TOCN = /^\s*\d{1,2}(?:\.\d{1,2}){0,3}\.?\s+[А-ЯЁA-Z][^\n]{2,90}?\s\d{1,3}\s*$/;
  const tocCache = new Map();
  function tocPage(pg) {   // страница оглавления: от шести строк «номер раздела … страница»
    let v = tocCache.get(pg); if (v !== undefined) return v;
    v = pg.split('\n').filter(l => TOCL.test(l) || TOCN.test(l)).length >= 6;
    if (tocCache.size > 2000) tocCache.clear(); tocCache.set(pg, v); return v;
  }
  // на странице оглавления — и строка раздела без номера страницы (перенос: «18.6 Очистка … насадки (для ⏎ … 60»)
  const isToc = (pg, line) => TOCL.test(line) || ((TOCN.test(line) || /^\s*\d{1,2}(?:\.\d{1,2}){1,3}\.?\s+[А-ЯЁA-Z]/.test(line)) && tocPage(pg));
  const pageTag = (doc, i) => doc.kind === 'pdf' ? `с. ${i + 1}` : doc.kind === 'image' ? 'текст фото' : 'текст документа';
  // первая строка, где есть ключ и шаблон числа; → { m, i (страница), line }
  // span — сколько следующих непустых строк ещё смотреть («…осуществляется от источника питания напряжением: ⏎ 12-42В»)
  function findLine(pages, key, re, skip, span) {
    for (let i = 0; i < pages.length; i++) {
      const lines = pages[i].split(/\n/).filter(l => l.trim());
      for (let k = 0; k < lines.length; k++) {
        if (!key.test(lines[k]) || isToc(pages[i], lines[k])) continue;
        // число — в той же строке, а если его там нет, то в следующей (перенос в таблице)
        const two = lines[k] + ' ' + (lines[k + 1] || '');
        if (skip && skip.test(two)) continue;
        let m = lines[k].match(re), at = k;
        if (!m && (m = two.match(re))) at = k + 1;   // число — в следующей строке: в источнике видны обе
        for (let j = 2; !m && j <= (span || 0) && k + j < lines.length; j++) { if (skip && skip.test(lines[k + j])) break; m = lines[k + j].match(re); at = k + j; }
        if (m) return { m, i, line: (at > k ? lines[k].trim().slice(0, 70) + ' … ' + lines[at].trim() : lines[k].trim()).slice(0, 140) };
      }
    }
    return null;
  }
  const count = (s, re) => { re.lastIndex = 0; const n = (s.match(re) || []).length; re.lastIndex = 0; return n; };

  // вид прибора: название документа весит больше всего, потом первые три страницы, потом весь текст (по логарифму —
  // сотня упоминаний в справочной главе не перевешивает заголовок)
  function classify(doc, pages) {
    const title = low(doc.name + ' ' + (doc.device || '')), head = low(pages.slice(0, 3).join('\n')), body = low(pages.join('\n'));
    const score = (sure, hint) => {
      const n = count(title, sure), h = count(head, sure), b = count(body, sure), hi = hint ? count(body, hint) : 0;
      return { s: (n ? 20 : 0) + 4 * Math.min(h, 5) + 3 * Math.log2(1 + b) + 0.6 * Math.min(hi, 10), n, h, b };
    };
    const all = TEMPLATES.map(t => Object.assign({ t, kind: t.kind }, score(t.sure, t.hint)))
      .concat(OTHER.map(([kind, re]) => Object.assign({ t: null, kind }, score(re)))).sort((a, b) => b.s - a.s);
    // Явное исполнение на карточке важнее общего заголовка многомодельного каталога.
    const code = title.match(/\b3051\s?(cd|tg|ta)(?=\d|\b|_)/i);
    if (code && ['datchik-davleniya', 'pdt-koplanarnyj'].includes(all[0].t?.id)) {
      return { best: all.find(x => x.t?.id === (code[1] === 'cd' ? 'pdt-koplanarnyj' : 'datchik-davleniya')), all };
    }
    const best = all[0];
    // признак должен быть в названии, на первых страницах или хотя бы дважды в тексте
    if (!best || best.s < 8 || !(best.n || best.h >= 1 || best.b >= 2) || (!best.t && !best.n && !best.h)) return { best: null, all };
    return { best, all };
  }

  // какой шаблон подходит к документу; force — вид, выбранный вручную. ok — модель можно строить.
  const cache = new Map();
  // OCR добавляет страницы по одной. Дата добавления PDF при этом остаётся прежней.
  const revision = d => JSON.stringify([d.name, d.device, d.changed || d.added, d.ocrAt, d.ocr?.map(x => x?.length)]);
  function analyze(doc, force) {
    if (!doc || doc.kind === 'note') return null;
    const key = doc.id + '|' + revision(doc) + '|' + (force || '');
    if (cache.has(key)) return cache.get(key);
    const pages = pagesOf(doc), text = low(doc.name + ' ' + (doc.device || '') + '\n' + pages.join('\n'));
    const noText = text.replace(/\s+/g, '').length < 40;
    let res, t = null, other = '';
    if (force) t = tplById(force);
    else if (!noText) {
      const c = classify(doc, pages);
      if (c.best && c.best.t) t = c.best.t;
      else if (c.best) other = c.best.kind;
    }
    if (!t) res = { ok: false, doc, other, why: noText ? 'в документе нет текста — распознайте сканы или выберите вид прибора вручную'
      : other ? `по тексту это ${other} — шаблона формы для него пока нет; можно выбрать похожий вид вручную` : 'вид прибора по тексту не узнан — выберите его вручную' };
    else {
      const found = EXTRACT[t.id](doc, pages, text);
      found.cons = Object.assign(CONS[t.id] ? CONS[t.id](doc, pages, text) : {}, makerModel(doc, pages));
      if (found.cdRanges || /without display\s+with lcd display/i.test(text)) delete found.cons.ind;
      found.parts = docParts(doc, pages);
      found.picPages = picPages(pages, found.parts);
      res = { ok: true, doc, template: t.id, kind: t.kind, found, manual: !!force, why: '' };
    }
    if (cache.size > 300) cache.clear();
    cache.set(key, res);
    return res;
  }
  const src = (doc, r) => `${pageTag(doc, r.i)}: «${r.line}»`;
  // первое совпадение не в оглавлении; skip — строка не годится («…место хранения, исключающее образование конденсата»)
  function findPage(pages, re, skip) {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    for (let i = 0; i < pages.length; i++) for (const m of pages[i].matchAll(g)) {
      const st = pages[i].lastIndexOf('\n', m.index) + 1, en = pages[i].indexOf('\n', m.index + m[0].length);
      const raw = pages[i].slice(st, en < 0 ? undefined : en), line = raw.trim().replace(/\s+/g, ' ');
      if (isToc(pages[i], raw) || (skip && skip.test(line))) continue;
      return { i, m, line: line.slice(0, 140) };
    }
    return null;
  }
  const cv = (doc, r, v) => ({ v, src: src(doc, r) });   // значение конструкции со строкой-источником

  /* ---------- изготовитель и модель — на табличку ---------- */
  const BRANDS = [['KROHNE', /krohne|кроне/gi], ['Endress+Hauser', /endress\s*\+?\s*hauser|эндресс/gi], ['Rosemount', /rosemount|розмаунт/gi], ['Emerson', /emerson|эмерсон/gi], ['Метран', /метран/gi], ['ЭРИС', /(?<![а-яё])эрис(?![а-яё])/gi],
    ['Dräger', /dr[äa]ger|дрегер/gi], ['МИРАКС', /миракс|mirax/gi], ['Yokogawa', /yokogawa|йокогава/gi], ['Siemens', /siemens|сименс/gi], ['ABB', /(?<![a-z])abb(?![a-z])/gi], ['Fisher', /fisher(?!\s*scientific)|фишер/gi],
    ['SAMSON', /samson|самсон/gi], ['Элемер', /элемер/gi], ['Теплоприбор', /теплоприбор/gi], ['Взлёт', /(?<![а-яё])вз[лл][её]т(?![а-яё])/gi], ['Honeywell', /honeywell/gi], ['VEGA', /(?<![a-z])vega(?![a-z])/gi], ['Chuanyi', /chuanyi/gi]];
  function makerModel(doc, pages) {
    const name = String(doc.device || doc.name || ''), head = pages.slice(0, 3).join('\n'), out = {};
    let best = null;
    for (const [lab, re] of BRANDS) { const n = count(name, re) * 6 + Math.min(count(head, re), 10); if (n >= 2 && (!best || n > best.n)) best = { lab, n, re }; }
    if (best) { const q = findPage(pages, new RegExp(best.re.source, 'i')); out.maker = { v: best.lab, src: q ? src(doc, q) : 'название документа' }; }
    // модель — из названия документа: «UFM 3030 Руководство…» → UFM 3030, «polytron_8310_…» → Polytron 8310
    let n = name.replace(/\.(pdf|docx?|xlsx?|txt|jpe?g|png)$/i, '').replace(/[_]+/g, ' ')
      .replace(/руководство\s+по\s+эксплуатации|инструкция(\s+по\s+эксплуатации)?|паспорт|(?<![а-яё])рэ(?![а-яё])|rukovodstvo|manual|изм\.?\s*\d+|\d-\d\d-\d\d-\d\d|\bru-ru\b.*$|russian|english|translated|rus\b/gi, ' ').replace(/\s+/g, ' ').trim();
    const m = n.match(/[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё+]*(?:-[A-Za-zА-Яа-яЁё]{2,})?(?:\s[A-Z](?=\s\d))?[\s-]?[A-Za-zА-Яа-я]?\s?\d{2,5}[A-Za-zА-Яа-я0-9]*(?:\s+\d{2,4})?/);
    let model = m ? m[0].replace(/-/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (/^[a-z]+\s?\d/.test(model) && !/t-?mass/i.test(model)) model = model.replace(/^[a-z]+/, s => s.length <= 4 ? s.toUpperCase() : s[0].toUpperCase() + s.slice(1));
    if (/t mass/i.test(model)) model = model.replace(/t mass/i, 't-mass');
    if (!model) { const q = n.match(/(?<![A-Za-z])([A-Z][a-z]{2,}[A-Za-z]*)\s?(\d)(?![\d.,])/); if (q) model = q[1] + ' ' + q[2]; }   // «Advant2» → Advant 2
    // без цифр в названии — латинское обозначение заглавными (VFD), иначе первое слово с заглавной, кроме вида прибора
    if (!model) { const ws = n.split(' '); model = ws.find(x => /^[A-Z][A-Z0-9-]{1,}$/.test(x)) || ws.find(x => x.length >= 3 && /^[A-ZА-ЯЁ]/.test(x) && !/^(датчик|преобразовател|расходомер|газоанализатор|руководство|вихрев|ультразвук|сигнализатор|термо|тепло)/i.test(x)) || ''; }
    if (best && low(model) === low(best.lab)) model = '';
    if (model) out.model = { v: model.slice(0, 24), src: 'название документа' };
    else if (best) {   // в названии модели нет («Датчик давления метран») — самое частое «Метран-150», «Rosemount 3051» на первых страницах
      const cnt = new Map(), re = new RegExp(`(?:${best.re.source})[\\s-]*(\\d{3,4}[A-Za-zА-Я]{0,3})(?![\\d.,])`, 'gi');
      for (const m of head.matchAll(re)) cnt.set(m[1].toUpperCase(), (cnt.get(m[1].toUpperCase()) || 0) + 1);
      const top = [...cnt].sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] >= 2) { const q = findPage(pages.slice(0, 3), new RegExp(`(?:${best.re.source})[\\s-]*${top[0]}`, 'i')); out.model = { v: /^[А-ЯЁ]/.test(best.lab) ? `${best.lab}-${top[0]}` : top[0], src: q ? src(doc, q) : 'первые страницы документа' }; }
    }
    return out;
  }

  /* ---------- подписи к рисункам устройства ---------- */
  // страница с рисунком устройства: заголовок «Конструкция», «Устройство…», «Составные части», «Внешний вид», «Передняя панель»…
  const FIG = /конструкц|устройств[оа]\s+(?:прибор|газоанализ|расходомер|датчик|преобразовател|изделия)|составн[а-яё]+\s+част|функциональн[а-яё]+\s+состав|внешний\s+вид|общий\s+вид|вид\s+устройства|описание\s+изделия|основные\s+(?:части|узлы|элементы)|передняя\s+панель|элементы\s+(?:индикации|управления)|exploded|components/i;
  // пункт подписи начинается с названия детали (а не «Код заказа», «Серийный номер» — это табличка)
  const PART0 = /^(?:крышк|корпус|фланец|фланц|датчик|сенсор|дисплей|индикатор|клавиш|кнопк|клемм|кабельн|ввод|мембран|фильтр|плат|модул|винт|болт|гайк|шайб|шильд|табличк|кронштейн|скоба|насадк|прокладк|штуцер|разъ|держател|основани|окно|магнит|преобразовател|конвертор|передатчик|приемник|излучател|вентил|трубк|блок|электронн|измерительн|защитн|заземл|трубн|изолирующ|стопорн|светодиод|кольц|уплотн|прибор в сборе|переходник|стойк|опор|smart|чувствительн|разделительн|поле\s|влагозащитн|насадк|соединител|коробк|зон[аы]\s|светодиод)/i;
  // заголовок раздела с рисунком устройства — отдельной короткой строкой, а не слово в тексте («конструкция диафрагмы позволяет…»)
  const figHead = pg => pg.split('\n').some(l => { const t = l.replace(/^#+\s*/, '').replace(/^(?:\d{1,2}(?:\.\d{1,2}){0,3}\.?|[A-ZА-Я]\.|рис(?:унок|\.)\s*\d+[.\d-]*\s*[–—-]?)\s*/i, '').trim(); return t.length >= 6 && t.length <= 60 && FIG.test(t) && FIG.exec(t).index === 0; });
  // не деталь: строки таблиц заказа и техданных, переносы, заголовки
  const NOTPART = /^(?:код|тип|материал|вариант|опци|пример|состояни|размер|диапазон|электромагнитн|часть\s)|■|[‐-]$|\(\s*$|\/\s|\/$|(?:ого|его|ых)$|\s(?:для|и|с|в|на)$/i;
  const HEADW = /^(?:описание|эксплуатаци|назначени|устройств|технически|общие|введени|монтаж|подключени|обслуживани|часть|раздел|глава)/;
  const STEP = /^(нажмите|откройте|снимите|установите|проверьте|подключите|выберите|введите|отверните|выкрутите|вставьте|закрепите|убедитесь|поверните|ослабьте|затяните|отсоедините|выньте|включите|выключите|подождите|press|remove|open|install|check)/i;
  function docParts(doc, pages) {
    const out = [], seen = new Set();
    pages.forEach((pg, i) => {
      const fig = figHead(pg), items = [], rows = pg.split('\n').map(r => r.replace(/\s+/g, ' ').trim()).filter(Boolean);
      rows.forEach((line, ri) => {
        // «1 Крышка  2 Дисплей» — несколько пунктов в строке (две колонки подписей)
        for (const m of line.matchAll(/(?:^|\s)(\d{1,2}|[A-F])[.)]?\s+([А-ЯЁA-Z«][^]{1,80}?)(?=\s+(?:\d{1,2}|[A-F])[.)]?\s+[А-ЯЁA-Z«]|$)/g)) {
          let t = m[2].trim();
          // подпись с переносом: «Держатель с блоком электроники (и опциональной ⏎ релейной платой)»
          if ((t.match(/\(/g) || []).length > (t.match(/\)/g) || []).length) {
            let x = t; for (let j = ri + 1; j < rows.length && j <= ri + 3 && /^[а-яёa-z0-9\/]/.test(rows[j]); j++) { x += ' ' + rows[j]; if (/\)/.test(rows[j])) break; }
            t = /\)/.test(x.slice(t.length)) && x.length <= 90 ? x.replace(/\(\s+/g, '(').replace(/\s+\//g, '/') : t.replace(/\s*\([^)]*$/, '');
          }
          if (!t || t.split(' ').length > 9 || STEP.test(t) || /^[А-ЯЁ][а-яё]+ите\s/.test(t) || /\.{4,}|\s\d{1,3}$/.test(t)) continue;   // шаги, оглавление
          if (/^\d+$/.test(m[1]) && +m[1] > 40) continue;
          if (FIG.test(t) && t.length < 40) continue;                                              // заголовок «3 Описание изделия»
          if (/^[A-F]$/.test(m[1]) && /часть\s*$/i.test(line.slice(0, m.index + 1))) continue;           // «Часть B Электронный конвертор»
          items.push({ n: m[1], t });
        }
      });
      // один номер дважды («2 Описание» — заголовок и «2 Скоба» — подпись): остаётся то, что начинается с названия детали
      for (let j = items.length - 1; j >= 0; j--) if (HEADW.test(low(items[j].t)) && items.some((x, q) => q !== j && x.n === items[j].n && PART0.test(low(x.t)))) items.splice(j, 1);
      // принимаем подписи, если это легенда (1, 2, 3 подряд) и в ней есть названия деталей
      let nums = new Set(items.filter(x => /^\d+$/.test(x.n)).map(x => +x.n));
      // номер страницы в колонтитуле («14 Endress+Hauser») — одиночный номер, равный номеру страницы
      if (nums.has(i + 1) && !nums.has(i) && !nums.has(i + 2)) { for (let j = items.length - 1; j >= 0; j--) if (items[j].n === String(i + 1)) items.splice(j, 1); nums.delete(i + 1); }
      const run = [...nums].some(n => nums.has(n + 1) && nums.has(n + 2));   // три номера подряд: 1-2-3 или 4-5-6
      const legend = run || items.filter(x => /^[A-F]$/.test(x.n)).length >= 2;
      // и это подписи деталей, а не перечень проверок: не меньше 40 % пунктов начинаются с названия детали
      const partsHit = items.filter(x => PART0.test(low(x.t))).length;
      if (legend && partsHit >= (fig ? 1 : 2) && partsHit >= items.length * 0.4) for (const x of items) {
        const k = i + '|' + low(x.t); if (seen.has(k)) continue; seen.add(k);
        out.push({ p: i + 1, n: x.n, t: x.t.slice(0, 90), f: fig ? 1 : 0 });
      }
      // подписи на рисунке без номеров (выноски): короткие строки с названием детали на странице «Конструкция/Состав»
      if (fig) rows.forEach((row, ri) => {
        let t = row.replace(/^#+\s*/, '');
        // выноска в две строки: «Электронный ⏎ модуль», «Влагозащитная ⏎ насадка»
        const nx = rows[ri + 1] || '';
        if (t.split(' ').length <= 2 && /^[а-яё][а-яё-]{2,}(?:\s[а-яё-]+)?$/.test(nx) && nx.length <= 20) t += ' ' + nx;
        if (t.length < 4 || t.length > 40 || !/^[А-ЯЁA-Z]/.test(t) || /[.:;,]$/.test(t) || /^\d/.test(t) || t.split(' ').length > 5 || NOTPART.test(t)) return;
        // название детали — в первых словах («Влагозащитная насадка», «OLED дисплей», «Стопорный винт»)
        if (!low(t).split(' ').slice(0, 3).some(w => PART0.test(w))) return;
        const k = i + '|' + low(t); if (seen.has(k)) return; seen.add(k);
        out.push({ p: i + 1, n: '', t, f: 1 });
      });
    });
    return out.slice(0, 90);
  }
  // страницы для картинок: где подписи к рисунку устройства, «внешний вид», обложка
  function picPages(pages, parts) {
    const out = [];
    const add = i => { if (i >= 0 && i < pages.length && !out.includes(i + 1) && out.length < 3) out.push(i + 1); };
    // сначала страницы «Конструкция / Устройство / Внешний вид» с подписями, потом страницы с самыми длинными подписями
    // страница с номерами позиций (от трёх) — рисунок устройства; выноски без номеров — только если на странице есть «Рисунок N»
    const byPage = new Map(); for (const x of parts) { const q = byPage.get(x.p) || { n: 0, u: 0, f: 0 }; if (x.n) q.n++; else q.u++; q.f = q.f || x.f; byPage.set(x.p, q); }
    [...byPage].filter(([p, q]) => q.n >= 3 || (q.u >= 4 && /(?:рисун[а-яё]*|рис\.)\s*\d/i.test(pages[p - 1] || '')))
      .sort((a, b) => (b[1].f - a[1].f) || (b[1].n + b[1].u - a[1].n - a[1].u)).slice(0, 2).forEach(([p]) => add(p - 1));
    const v = pages.findIndex(pg => /(?:рисун[а-яё]*|рис\.)\s*\d+\s*[–—-]?\s*(?:внешний|общий)\s+вид|внешний\s+вид\s+(?:прибора|газоанализатора|расходомера|датчика)/i.test(pg));
    add(v);
    add(pages.findIndex(pg => /3051C Coplanar Flange Dimensional Drawing/i.test(pg)));
    add(0);
    return out;
  }

  /* ---------- конструкция: признаки из текста ---------- */
  const WORDN = { одно: 1, один: 1, двух: 2, два: 2, двумя: 2, две: 2, трех: 3, три: 3, тремя: 3, четырех: 4, четыре: 4, пяти: 5, пять: 5 };
  const toN = s => /^\d+$/.test(s) ? +s : WORDN[low(s)] || 0;
  function linesN(doc, pages) {   // строк на дисплее: «4-строчный», «3-я строка»
    let r = findPage(pages, /(\d|одно|двух|трех|трёх|четырех)\s*-?\s*(?:х\s*)?строчн/i);
    if (r) { const n = toN(low(r.m[1])); if (n >= 1 && n <= 4) return cv(doc, r, n); }
    let best = null;
    for (let i = 0; i < pages.length; i++) for (const m of pages[i].matchAll(/(\d)\s*-?\s*я\s+(?:лини[яи]\s*\(?\s*\w*\s*\)?\s*)?строк/gi)) { const n = +m[1]; if (n >= 1 && n <= 4 && (!best || n > best.n)) best = { n, i, m }; }
    if (best) { const q = findPage([pages[best.i]], new RegExp(best.m[0].replace(/[()]/g, '.'), 'i')); return { v: best.n, src: `${pageTag(doc, best.i)}: «${q ? q.line : best.m[0]}»` }; }
    return null;
  }
  const CONS = {
    'rashodomer-uz'(doc, pages) {
      const c = {};
      // число лучей: «трех ультразвуковых лучей», «3-лучевой»; иначе — наибольший номер пути, если он встречается не раз
      let r = findPage(pages, /(\d|одно|двух|трех|трёх|четырех|пяти)\s*-?\s*(?:х\s*)?лучев/i) || findPage(pages, /(\d|двумя|тремя|трех|трёх|три|два|четыре|пять)\s+(?:акустическ[а-яё]+|ультразвуков[а-яё]+|измерительн[а-яё]+)\s+(?:луч|пут|канал)/i);
      if (r) { const n = toN(low(r.m[1])); if (n >= 1 && n <= 5) c.nb = cv(doc, r, n); }
      if (!c.nb) {
        const cnt = {}; pages.forEach(pg => { for (const m of pg.matchAll(/(?:путь|луч|канал)\s*(\d)(?!\d)/gi)) cnt[m[1]] = (cnt[m[1]] || 0) + 1; });
        const n = Math.max(0, ...Object.keys(cnt).filter(k => cnt[k] >= 2).map(Number));
        if (n >= 1 && n <= 5) { const q = findPage(pages, new RegExp(`(?:путь|луч|канал)\\s*${n}(?!\\d)`, 'i')); c.nb = cv(doc, q, n); }
      }
      r = findPage(pages, /(?:нижн|верхн)[а-яё]*\s+пут/i);
      if (r) c.layout = cv(doc, r, 0); else { r = findPage(pages, /вертикальн[а-яё]*\s+плоскост/i); if (r) c.layout = cv(doc, r, 1); }
      // исполнение: компактное или раздельное — что чаще; в документе обычно оба, выбор сохраняется на вкладке «Размеры»
      const all = low(pages.join('\n')), k = count(all, /компактн/g), f = count(all, /раздельн|разнесенн|отдельн[а-яё]+\s+(?:исполнени|верси)/g);
      r = findPage(pages, k >= f ? /компактн/i : /раздельн|разнесенн|отдельн[а-яё]+\s+(?:исполнени|верси)/i); if (r && (k || f)) c.ver = { v: k >= f ? 0 : 1, src: `${src(doc, r)}; в документе компактное — ${k}, раздельное — ${f} упоминаний` };
      r = findPage(pages, /стеклянн[а-яё]*\)?\s*крышк|крышк[а-яё]*\s*\(?\s*стеклянн|глух[а-яё]*\)?\s*крышк|передн[а-яё]+\s*\(\s*стеклянн/i); if (r) c.conv = cv(doc, r, 0);
      const dl = linesN(doc, pages); if (dl) c.dl = dl;
      r = findPage(pages, /(\d|три|две|четыре)\s+(?:клавиш|кнопк)/i);
      if (r) { const n = toN(low(r.m[1])); if (n >= 1 && n <= 4) c.keys = cv(doc, r, n); }
      if (!c.keys) { const sides = new Set(); let q = null; pages.forEach((pg, i) => { for (const m of pg.matchAll(/(лев|прав|центральн|средн)[а-яё]*\s+клавиш/gi)) { sides.add(low(m[1])); if (!q) q = { i, m }; } }); if (sides.size >= 2 && q) { const z = findPage([pages[q.i]], /(лев|прав|центральн|средн)[а-яё]*\s+клавиш/i); c.keys = { v: sides.size >= 3 || sides.has('центральн') ? 3 : 2, src: `${pageTag(doc, q.i)}: «${z.line}»` }; } }
      r = findPage(pages, /магнитн[а-яё]*\s+(?:датчик|ключ|стерж|переключ)/i); if (r) c.mag = cv(doc, r, 1);
      r = findPage(pages, /отдельн[а-яё]+\s+кабельн[а-яё]+\s+ввод|(?:два|2)\s+кабельн[а-яё]+\s+ввод/i); if (r) c.ng = cv(doc, r, 2);
      return c;
    },
    'gazoanalizator'(doc, pages) {
      const c = {};
      let r = findPage(pages, /основани[а-яё]*\s+корпус|держател[а-яё]*\s+с\s+блоком\s+электрон/i); if (r) c.housing = cv(doc, r, 1);
      else { r = findPage(pages, /прямоугольн[а-яё]*\s+корпус/i); if (r) c.housing = cv(doc, r, 2); else { r = findPage(pages, /крышк[а-яё]*\s+(?:корпуса\s+)?(?:имеется\s+)?стеклянн|стеклянн[а-яё]*\s+окн/i); if (r) c.housing = cv(doc, r, 0); } }
      // вводы: «Два ввода кабелей … по обеим сторонам», иначе «три резьбовых ввода» минус нижний ввод сенсора
      r = findPage(pages, /(\d|два|три|один|четыре)\s+ввод[а-яё]*\s+кабел/i);
      if (r) { const n = toN(low(r.m[1])); if (n >= 1 && n <= 3) c.ng = cv(doc, r, n); }
      if (!c.ng) { r = findPage(pages, /(\d|два|три|четыре)\s+резьбов[а-яё]+\s+(?:ввод|выход)/i); if (r) { let n = toN(low(r.m[1])); if (/нижн[а-яё]*\s+ввод/i.test(pages.join('\n'))) n--; if (n >= 1 && n <= 3) c.ng = cv(doc, r, n); } }
      r = findPage(pages, /проушин/i); if (r) c.lugs = cv(doc, r, 1);
      r = findPage(pages, /стопорн[а-яё]*\s+винт/i); if (r) c.stop = cv(doc, r, 1);
      r = findPage(pages, /магнитн[а-яё]*\s+(?:ключ|переключ)/i); if (r) c.mag = cv(doc, r, 1);
      r = findPage(pages, /влагозащитн[а-яё]*\s+насадк|брызгозащитн|защитн[а-яё]+\s+насадк/i); if (r) c.capk = cv(doc, r, 0);
      else { r = findPage(pages, /крышк[а-яё]*\s+сенсора/i); if (r) c.capk = cv(doc, r, 1); }
      return c;
    },
    'datchik-davleniya'(doc, pages) {
      const c = {};
      let r = findLine(pages, /процесс|технологическ|штуцер|присоедин/i, /([MМ]\s?20\s?[×xх]\s?1[.,]5|G\s?1\/2|1\/2\s?[–-]?\s?14\s?NPT|1\/2\s?NPT|1\/4\s?NPT|фланц[а-яё]*\s+(?:с\s+)?мембран|мембранн[а-яё]+\s+разделител)/i, /переходник|монтажн[а-яё]+\s+част|ниппел/i);
      if (r) { const t = low(r.m[1]); c.conn = { v: /npt/.test(t) ? 1 : /фланц|мембран/.test(t) ? 2 : 0, src: `${pageTag(doc, r.i)}: «${r.line}»` }; }
      const twoCh = findPage(pages, /клеммн[а-яё]+\s+отсек|отсек[а-яё]*\s+электрон|двухкамерн|закрыт[а-яё]*\s+крышками\s+\d+\s*,\s*\d+|крышк[а-яё]*\s+со\s+стороны\s+клеммн/i), din = findPage(pages, /din\s*43650|en\s*175301|штепсельн[а-яё]+\s+разъ/i);
      if (din && !twoCh && count(pages.join('\n'), /din\s*43650|en\s*175301|штепсельн/gi) >= 3) c.hous = cv(doc, din, 1); else if (twoCh) c.hous = cv(doc, twoCh, 0);
      r = findPage(pages, /индикатор|жки|дисплей|lcd/i); if (r) c.ind = cv(doc, r, 1);
      return c;
    },
    'rashodomer-termo'(doc, pages) {
      const c = {};
      let r = findPage(pages, /врезн[а-яё]*\s+датчик|вставн[а-яё]*\s+(?:трубк|исполнен|датчик)|insertion|t-mass\s*i\s*\d/i); if (r) c.ins = cv(doc, r, 0);
      else { r = findPage(pages, /встраиваем|измерительн[а-яё]+\s+трубк|t-mass\s*f\s*\d|inline/i); if (r) c.ins = cv(doc, r, 1); }
      const dl = linesN(doc, pages); if (dl) c.dl = dl;
      r = findPage(pages, /длина\s+вставной\s+трубки[\s\S]{0,160}?\n\s*(\d{3})\s+\d+/i); if (r) c.Lp = { v: num(r.m[1]), src: `${pageTag(doc, r.i)}: «Длина вставной трубки … ${r.m[1]} мм» (наименьшая из таблицы)` };
      return c;
    },
    'termopreobrazovatel'(doc, pages) { return consTermop(doc, pages); },
    'klapan-pozicioner'(doc, pages) {
      const c = {}, all = low(pages.join('\n'));
      // действие привода — только если в тексте одно из двух (в руководстве позиционера часто описаны оба)
      const open = /air\s*to\s*open|воздух[а-яё]*\s+открыва|нормально[\s-]+закрыт/i, close = /air\s*to\s*close|воздух[а-яё]*\s+закрыва|нормально[\s-]+открыт/i;
      const o = open.test(all), z = close.test(all);
      if (o !== z) { const r = findPage(pages, o ? open : close); if (r) c.act = cv(doc, r, o ? 0 : 1); }
      let r = findPage(pages, /дисплей|жки|жк-индикатор|lcd|display/i); if (r) c.ind = cv(doc, r, 1);
      r = findPage(pages, /(?:кабельн[а-яё]*\s+ввод|электрическ[а-яё]*\s+(?:присоедин|подключ)|электрика|conduit)[^\n]{0,60}?([MМ]\s?20(?:\s?[×xх]\s?1[.,]5)?|1\/2\s?[–-]?\s?(?:14\s?)?NPT|½\s?NPT)/i);
      if (r) c.vvod = cv(doc, r, /20/.test(r.m[1]) && !/npt/i.test(r.m[1]) ? 'M20×1,5' : '1/2–14 NPT');
      return c;
    },
    // показывающий манометр: чувствительный элемент (сильфон или трубка Бурдона — что названо в тексте), штуцер, единица шкалы
    'manometr'(doc, pages, text) {
      const c = {};
      const nb = count(text, /трубк[а-яё]*\s+бурдона|трубчат[а-яё]*\s+пружин|манометрическ[а-яё]*\s+пружин/gi), ns = count(text, /сильфон/gi);
      let r;
      if (ns > nb) { r = findPage(pages, /сильфон/i); if (r) c.el = cv(doc, r, 1); }
      else if (nb) { r = findPage(pages, /трубк[а-яё]*\s+бурдона|трубчат[а-яё]*\s+пружин|манометрическ[а-яё]*\s+пружин/i); if (r) c.el = cv(doc, r, 0); }
      const ra = findPage(pages, /радиальн[а-яё]*\s+(?:штуцер|присоедин|расположени)|штуцер[а-яё]*\s+радиальн/i), ax = findPage(pages, /осев[а-яё]*\s+(?:штуцер|присоедин|расположени)|штуцер[а-яё]*\s+осев|торцев[а-яё]*\s+штуцер/i);
      if (ra && !ax) c.shtu = cv(doc, ra, 0); else if (ax && !ra) c.shtu = cv(doc, ax, 1);
      const rg = manoRange(doc, pages); if (rg) c.ed = { v: rg.unit, src: rg.src };
      return c;
    }
  };
  // пределы шкалы манометра: «Диапазон показаний 0…1,6 МПа», «верхний предел измерений 1,6 МПа», «-0,1…0,15 МПа»
  const MANO_U = [['кгс/см²', /кгс\s?\/\s?см/i], ['мм вод. ст.', /мм\s?вод/i], ['МПа', /мпа|mpa/i], ['кПа', /кпа|kpa/i], ['бар', /бар|bar/i], ['psi', /psi/i], ['Па', /па|pa/i]];
  function manoRange(doc, pages) {
    const U = '(кгс\\s?\\/\\s?см\\s?[2²]|мм\\s?вод[а-яё.]*\\s?ст\\.?|МПа|MPa|кПа|kPa|бар|bar|psi|Па|Pa)(?![а-яёa-z])';
    const N = '([-−–]?\\s?\\d+(?:[.,]\\d+)?)';
    const unitOf = t => (MANO_U.find(([, re]) => re.test(t)) || ['МПа'])[0];
    let r = findLine(pages, /диапазон|предел|шкал|показани/i, new RegExp(`(?:от\\s*)?${N}\\s*(?:\\.\\.\\.|…|до|[-–—])\\s*${N}\\s*${U}`, 'i'));
    if (r) {
      const lo = num(r.m[1].replace(/[−–]/, '-')), hi = num(r.m[2].replace(/[−–]/, '-'));
      if (hi > lo && isFinite(lo) && isFinite(hi)) return { lo, hi, unit: unitOf(r.m[3]), src: src(doc, r) };
    }
    r = findLine(pages, /верхн[а-яё]*\s+предел/i, new RegExp(`${N}\\s*${U}`, 'i'));
    if (r) { const hi = num(r.m[1].replace(/[−–]/, '-')); if (hi > 0) return { lo: 0, hi, unit: unitOf(r.m[2]), src: src(doc, r) }; }
    return null;
  }

  /* ---------- ультразвуковой расходомер ---------- */
  function extractUz(doc, pages) {
    const f = {};
    let r = findPage(pages, /метод[a-zа-яё ]{0,30}времени\s+прохождени|разност[a-zа-яё]*\s+времени\s+прохождени|времени\s+прохождени|ультразвуков[а-яё]+\s+лучей/i); if (r) f.principle = { src: src(doc, r) };
    r = findPage(pages, /V\s*m\s*=\s*G\s*k|Gk\s*[×x*]|v\s+GK\s+t/i); if (r) f.formula = { src: pageTag(doc, r.i) };
    r = findPage(pages, /скорост[a-zа-яё]*\s+потока\s*(?:от\s*)?(\d+[.,]?\d*)\s*[-–…]\s*(\d+[.,]?\d*)\s*м\/с/i) || findPage(pages, /(\d+[.,]?\d*)\s*м\/с\s*(?:[≤<]=?)?\s*v\s*(?:[≤<]=?)?\s*(\d+[.,]?\d*)\s*м\/с/i);   // знаки ≤ шрифтом-символом в тексте теряются
    if (r) { const a = num(r.m[1]), b = num(r.m[2]); if (a > 0 && b > a && b < 100) { f.vmin = { v: a, src: src(doc, r) }; f.vmax = { v: b, src: src(doc, r) }; } }
    if (!f.vmin) {   // «Qмин … (v мин = 0,5 м/с)», «Q макс … (v макс = 20 м/с)»
      const a = findPage(pages, /v\s*мин\s*=\s*(\d+[.,]?\d*)\s*м\/с/i), b = findPage(pages, /v\s*макс\s*=\s*(\d+[.,]?\d*)\s*м\/с/i);
      if (a && b && num(b.m[1]) > num(a.m[1]) && num(b.m[1]) < 100) { f.vmin = { v: num(a.m[1]), src: src(doc, a) }; f.vmax = { v: num(b.m[1]), src: src(doc, b) }; }
    }
    r = findPage(pages, /(?:постоянн[a-zа-яё]+\s+времени|время\s+интегрирован)[\s\S]{0,220}?(\d+[.,]\d+)\s*(?:до|[-–…]|\.\.\.)\s*(\d+[.,]?\d*)\s*(?:сек|с(?![а-яё]))/i); if (r) f.tau = { min: num(r.m[1]), max: num(r.m[2]), src: src(doc, r) };
    const msg = (re, def) => { const q = findPage(pages, re); return q ? { v: q.m[0].replace(/\s+/g, ' ').trim(), src: src(doc, q) } : { v: def, src: '' }; };
    f.msg = { empty: msg(/ПУСТАЯ\s+ТРУБА|ТРУБА\s+ПУСТА|EMPTY\s+PIPE/, 'пустая труба'), open: msg(/ОБРЫВ_СЕНС|РАЗРЫВ(?=\s|$)|OPEN\s+CIRC/m, 'обрыв сенсора'), unrel: msg(/НЕДОСТ[ОO]?ВЕРН[ОO]?|UNRELIABLE/, 'недостоверно'), over: msg(/РАСХОД\s*>\s*МАКС|FLOW\s*>\s*MAX/, 'расход больше максимума') };
    f.faults = {};
    r = findPage(pages, /ОБРЫВ_СЕНС|обрыв\s+сенсор|не\s+подключен\s+или\s+вышел\s+из\s+строя/i); if (r) f.faults.sens_open = src(doc, r);
    r = findPage(pages, /ПУСТАЯ\s+ТРУБА|ТРУБА\s+ПУСТА|не\s+полностью\s+заполнена|заполнена\s+не\s+полностью/i); if (r) f.faults.empty = src(doc, r);
    r = findPage(pages, /газ\s+скапливается|пузырьк[a-zа-яё]*\s+газа|включени[a-zа-яё]*\s+газ/i); if (r) f.faults.gas = src(doc, r);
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
    const tv = dampTau(doc, pages); if (tv) f.tau = tv;
    f.faults = {};
    r = findPage(pages, /зонд[^\n]{0,80}МОм|МОм[^\n]{0,80}зонд/i); if (r) f.faults.probe_r = src(doc, r);
    r = findPage(pages, /заедани/i); if (r) f.faults.stuck = src(doc, r);
    r = findPage(pages, /вибрац[a-zа-яё]*\s+труб/i); if (r) f.faults.vibration = src(doc, r);
    return f;
  }
  /* ---------- тепловой расходомер ---------- */
  function extractTermo(doc, pages) {
    const f = { faults: {} };
    let r = findPage(pages, /термическ[а-яё]*\s+дисперс|thermal\s+dispersion|принцип[а-яё]*\s+измерени[а-яё]*[^\n]{0,60}(?:тепл|термич)/i); if (r) f.principle = { src: 'Принцип в документе: ' + src(doc, r) };
    r = findPage(pages, /(?:высок[а-яё]+\s+скорост[а-яё]+[^\n]{0,30}|>\s*)(\d{2,3})\s*м\/с/i); if (r) f.vhigh = { v: num(r.m[1]), src: src(doc, r) };
    r = findPage(pages, /загрязн[а-яё]+\s+газ|насыщенн[а-яё]+\s+или\s+загрязн/i); if (r) f.faults.dirt = src(doc, r);
    r = findPage(pages, /конденсат/i, /хранени|транспортир/i); if (r) f.faults.cond = src(doc, r);
    r = findPage(pages, /прям[а-яё]+\s+участ|входн[а-яё]+\s+участ/i); if (r) f.faults.short = src(doc, r);
    const tv = dampTau(doc, pages); if (tv) f.tau = tv;
    return f;
  }
  // демпфирование: одно число — это и есть значение; диапазон настройки («0 до 999,9 с») — не значение:
  // берётся 1 с в пределах диапазона с пометкой (раньше бралась верхняя граница — 999,9 с, показания стояли)
  function dampTau(doc, pages) {
    const r = findPage(pages, /демпфир[^\n]{0,60}?(?:(\d+[.,]?\d*)\s*(?:с\s*)?(?:до|…|\.\.\.|[-–—])\s*)?(\d+[.,]?\d*)\s*(?:с|сек)(?![а-яё])/i);
    if (!r) return null;
    const b = num(r.m[2]);
    if (r.m[1] != null) { const a = num(r.m[1]); if (!(b > a)) return null; const v = Math.min(Math.max(1, a), b); return { v, min: a, max: b, src: `${src(doc, r)} — настраивается в этих пределах; ${fmt(v)} с — по умолчанию, не проверено` }; }
    return b > 0 && b <= 100 ? { v: b, src: src(doc, r) } : null;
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
    f.currents = { nosensor: cur(/нет\s+связи\s+с\s+сенсором|обрыв\s+датчика|неисправность\s+прибора/, v => v > 0 && v < 4), over: cur(/превышени[a-zа-яё]*\s+(?:измерительн[a-zа-яё]+\s+)?диапазон[a-zа-яё]*(?:\s+показаний)?|превышени[a-zа-яё]*\s+максимальн[a-zа-яё]*/, v => v > 20 && v < 24) };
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
  /* ---------- термопреобразователь (ТС, ТП) в гильзе ---------- */
  // конструкция: вид элемента (что чаще: ТС или ТП), НСХ, схема подключения, тип термопары, присоединение гильзы, преобразователь в головке
  function consTermop(doc, pages) {
    const c = {}, all = low(pages.join('\n'));
    const RE_TS = /термопреобразовател[а-яё]*\s+сопротивлени|термосопротивлен|термометр[а-яё]*\s+сопротивлени|(?<![a-z])pt\s?100|(?<![а-яё])тс[пм](?![а-яё])|(?<![a-z])rtd(?![a-z])|(?<![\dа-яё])100[пм](?![а-яё])/gi;
    const RE_TP = /термопар|термоэлектрическ|(?<![а-яё])тх[ак](?![а-яё])|(?<![а-яё])тнн(?![а-яё])|(?<![а-яё])тжк(?![а-яё])|thermocouple|холодн[а-яё]*\s+спа/gi;
    const nts = count(all, RE_TS), ntp = count(all, RE_TP);
    if (nts || ntp) { const v = ntp > nts ? 1 : 0, r = findPage(pages, v ? RE_TP : RE_TS); if (r) c.vid = { v, src: `${src(doc, r)}; в документе ТС — ${nts}, ТП — ${ntp} упоминаний` }; }
    let r = findPage(pages, /(?<![a-z])pt\s?1000(?!\d)/i); if (r && count(all, /pt\s?1000(?!\d)/gi) * 2 >= count(all, /pt\s?100(?!\d)/gi)) c.ts = cv(doc, r, 1);
    else if ((r = findPage(pages, /(?<![a-z])pt\s?100(?!\d)|(?<![\d])100п(?![а-яё])|(?<![а-яё])тсп(?![а-яё])/i))) c.ts = cv(doc, r, 0);
    else if ((r = findPage(pages, /(?<![а-яё])тсм(?![а-яё])|(?<![\d])100м(?![а-яё])|cu\s?100|медн[а-яё]*\s+(?:тс|термопреобразовател)/i))) c.ts = cv(doc, r, 2);
    // схема: из упомянутых 2-, 3-, 4-проводной берётся наибольшая (так меньше ошибка от линии) — с пометкой
    const nws = [4, 3, 2].filter(n => new RegExp(`${n}\\s*-?\\s*(?:х\\s*)?проводн|${['', '', 'двух', 'трех', 'четырех'][n]}проводн`, 'i').test(all));
    if (nws.length) { const n = nws[0]; r = findPage(pages, new RegExp(`${n}\\s*-?\\s*(?:х\\s*)?проводн|${['', '', 'двух', 'тр[её]х', 'четыр[её]х'][n]}проводн`, 'i')); if (r) c.nw = { v: n, src: src(doc, r) + (nws.length > 1 ? `; в документе есть ${nws.slice().reverse().join('-, ')}-проводная — выбрана ${n}-проводная, проверьте` : '') }; }
    const tcs = [[0, /тип[а-яё]*\s*K(?![a-zа-яё])|(?<![а-яё])тха(?![а-яё])|хромель[\s–-]*алюмел|type\s+k(?![a-z])/gi], [1, /тип[а-яё]*\s*N(?![a-zа-яё])|(?<![а-яё])тнн(?![а-яё])|нихросил|type\s+n(?![a-z])/gi], [2, /тип[а-яё]*\s*J(?![a-zа-яё])|(?<![а-яё])тжк(?![а-яё])|железо[\s–-]*константан|type\s+j(?![a-z])/gi]]
      .map(([v, re]) => ({ v, re, n: count(pages.join('\n'), re) })).filter(x => x.n).sort((a, b) => b.n - a.n);
    // тип термопары — только у ТП; перечень «типов J, K, N, T» (как у преобразователя на много входов) — помечается
    const lst = pages.join('\n').match(/тип[а-яё]*\s+([KNJTERSBL](?:\s*,\s*[KNJTERSBL]){1,8})(?![a-zа-яё])/);
    if (c.vid && c.vid.v === 1 && tcs.length && (r = findPage(pages, tcs[0].re))) c.tc = { v: tcs[0].v, src: src(doc, r) + (lst ? `; в документе перечислены типы ${lst[1]} — проверьте` : '') };
    else if (c.vid && c.vid.v === 1 && lst) { const v = ['K', 'N', 'J'].findIndex(x => lst[1].includes(x)); r = findPage(pages, /тип[а-яё]*\s+[KNJTERSBL](?:\s*,\s*[KNJTERSBL])/); if (v >= 0 && r) c.tc = { v, src: `${src(doc, r)}; в документе перечислены типы ${lst[1]} — выбран ${'KNJ'[v]}, проверьте` }; }
    const gvs = [[0, /резьбов[а-яё]*\s+(?:защитн[а-яё]*\s+)?гильз|гильз[а-яё]*\s+резьбов|гильз[а-яё]*\s+с\s+резьб/gi], [1, /приварн[а-яё]*\s+(?:защитн[а-яё]*\s+)?гильз|гильз[а-яё]*\s+(?:приварн|под\s+приварк)|вварн[а-яё]*\s+гильз/gi], [2, /фланцев[а-яё]*\s+(?:защитн[а-яё]*\s+)?гильз|гильз[а-яё]*\s+(?:с|под)\s+фланц/gi]]
      .map(([v, re]) => ({ v, re, n: count(pages.join('\n'), re) })).filter(x => x.n).sort((a, b) => b.n - a.n);
    if (gvs.length && (r = findPage(pages, gvs[0].re))) c.gv = cv(doc, r, gvs[0].v);
    r = findPage(pages, /преобразовател[а-яё]*\s+(?:монтируется\s+|устанавлива[а-яё]+\s+)?в\s+(?:соединительн[а-яё]*\s+)?головк|в\s+головку\s+(?:датчика|din|форм)|(?<![a-z\d])644\s?h(?![a-z])|нормирующ[а-яё]*\s+преобразовател/i); if (r) c.ip = cv(doc, r, 1);
    return c;
  }
  function extractTermop(doc, pages) {
    const f = { faults: {} };
    let r = findPage(pages, /термопреобразовател[а-яё]*\s+сопротивлени|термометр[а-яё]*\s+сопротивлени|термо-?\s?эдс|термоэлектрическ|сопротивлени[а-яё]*\s+(?:ТС|чувствительн|первичн)/i); if (r) f.principle = { src: 'Принцип в документе: ' + src(doc, r) };
    // шкала: «4 мА = 0 °C, 20 мА = 100 °C»
    r = findPage(pages, /4\s*мА\s*[=–-]\s*(-?\d+(?:[.,]\d+)?)\s*°?\s*[CС][^\n]{0,40}?20\s*мА\s*[=–-]\s*(-?\d+(?:[.,]\d+)?)\s*°?\s*[CС]/i);
    if (r && num(r.m[2]) > num(r.m[1])) { f.lrv = { v: num(r.m[1]), src: src(doc, r) }; f.urv = { v: num(r.m[2]), src: src(doc, r) }; }
    // ток аварии и насыщения — в строке с ключевым словом
    const hiA = findLine(pages, /авари|отказ|alarm|failure/i, /(2[1-3](?:[.,]\d{1,2})?)\s*мА/i, /насыщ|saturat/i), loA = findLine(pages, /авари|отказ|alarm|failure/i, /(3[.,][5-7]\d?)\s*мА/i, /насыщ|saturat/i);
    if (hiA || loA) f.alarm = { hi: hiA ? num(hiA.m[1]) : 21, lo: loA ? num(loA.m[1]) : 3.6, src: [...new Set([hiA && `${pageTag(doc, hiA.i)}: «${hiA.line}»`, loA && `${pageTag(doc, loA.i)}: «${loA.line}»`].filter(Boolean))].join('; ') + (hiA && loA ? '' : '; второй уровень — NAMUR NE 43, не проверено') };
    const hiS = findLine(pages, /насыщ|saturat/i, /(20[.,]5\d?)/i), loS = findLine(pages, /насыщ|saturat/i, /(3[.,][89]\d?)/i);
    if (hiS || loS) f.sat = { hi: hiS ? num(hiS.m[1]) : 20.5, lo: loS ? num(loS.m[1]) : 3.8, src: [...new Set([hiS && `${pageTag(doc, hiS.i)}: «${hiS.line}»`, loS && `${pageTag(doc, loS.i)}: «${loS.line}»`].filter(Boolean))].join('; ') + (hiS && loS ? '' : '; второй уровень — NAMUR NE 43, не проверено') };
    const tv = dampTau(doc, pages); if (tv) f.damp = tv;
    r = findPage(pages, /обрыв[^\n]{0,60}(?:ПП|первичн|датчик|термопреобразовател|термопар|чувствительн|sensor|цеп)|(?:open|broken)\s+sensor/i); if (r) f.faults.open = src(doc, r);
    r = findPage(pages, /коротк[а-яё]*\s+замыкани|(?<![а-яё])кз(?![а-яё])|short(?:ed)?\s+sensor/i); if (r) f.faults.short = src(doc, r);
    r = findPage(pages, /сопротивлени[а-яё]*\s+(?:линии|проводов|соединительн)|(?:2|двух)\s*-?\s*проводн/i); if (r) f.faults.line = src(doc, r);
    return f;
  }
  /* ---------- регулирующий клапан с позиционером ---------- */
  const BAR = { 'бар': 1, 'bar': 1, 'мпа': 10, 'mpa': 10, 'кпа': 0.01, 'kpa': 0.01, 'psi': 0.0689476 };
  function extractKlapan(doc, pages) {
    const f = { faults: {} };
    // давление питания: диапазон «1,4…7 бар», «0,14–0,7 МПа», иначе «максимум 10,0 бар»
    const key = /давлени[а-яё]*\s+питани|воздух[а-яё]*\s+питани|supply\s+pressure|питани[а-яё]*\s+воздух/i;
    let r = findLine(pages, key, /(\d+[.,]?\d*)\s*(?:…|\.\.\.|–|—|-|до)\s*(\d+[.,]?\d*)\s*(бар|bar|МПа|MPa|кПа|kPa|psi)(?![а-яёa-z])/i, null, 2);
    if (r) { const k = BAR[low(r.m[3])], a = num(r.m[1]) * k, b = num(r.m[2]) * k; if (b > a && b <= 16) f.psup = { min: +a.toFixed(2), max: +b.toFixed(2), src: `${pageTag(doc, r.i)}: «${r.line}»` }; }
    if (!f.psup) { r = findLine(pages, key, /максим[а-яё]*\s+(\d+[.,]?\d*)\s*(бар|bar|МПа|MPa)/i, null, 2); if (r) { const b = num(r.m[1]) * BAR[low(r.m[2])]; if (b > 0 && b <= 16) f.psup = { min: null, max: b, src: `${pageTag(doc, r.i)}: «${r.line}»` }; } }
    // ход штока: «Ход: линейный 6,5–606 мм», «от 3,6 до 30 мм»
    r = findLine(pages, /(?<![а-яё])ход(?:а|ом|у)?(?![а-яё])|travel|stroke/i, /(\d+[.,]?\d*)\s*(?:…|\.\.\.|–|—|-|до)\s*(\d+[.,]?\d*)\s*мм/i);
    if (r) { const a = num(r.m[1]), b = num(r.m[2]); if (b > a && b < 2000) f.stroke = { min: a, max: b, src: `${pageTag(doc, r.i)}: «${r.line}»` }; }
    r = findPage(pages, /4\s*(?:…|\.\.\.|–|—|-)\s*20\s*(?:мА|mA)/i); if (r) f.input = { src: src(doc, r) };
    r = findPage(pages, /(3[.,]\d{1,2})\s*мА\s+для\s+работы/i) || findPage(pages, /без\s+перезапуска[^\n]{0,40}?(3[.,]\d{1,2})\s*мА/i) || findPage(pages, /(?:ниже|меньше)\s+(3[.,]\d{1,2})\s*мА/i);
    if (r) { const v = num(r.m[1]); if (v >= 3 && v < 4) f.imin = { v, src: src(doc, r) }; }
    r = findPage(pages, /сравнива[а-яё]+[^\n]{0,40}ход|сопло[\s-]+заслонк|заслонк[а-яё]*[\s-]+сопл|датчик[а-яё]*\s+холла|i\/p[\s-]*преобразовател|электропневматическ[а-яё]+\s+(?:позиционер|преобразовател)/i); if (r) f.principle = { src: 'Принцип в документе: ' + src(doc, r) };
    r = findPage(pages, /равнопроцентн|equal\s+percentage/i); if (r) f.chars = { src: src(doc, r) };
    r = findPage(pages, /негерметичн|утечк[а-яё]*\s+(?:воздух|в\s+привод|мембран)/i); if (r) f.faults.leak = src(doc, r);
    r = findPage(pages, /привод\s+заблокирован|трени[ея]|заедани|сальник/i); if (r) f.faults.stick = src(doc, r);
    r = findPage(pages, /нет\s+воздуха|supply\s+pressure\s+lo|мало\s+(?:воздуха|давлени)|недостаточн[а-яё]*\s+давлени/i); if (r) f.faults.noair = src(doc, r);
    r = findPage(pages, /штифт|travel\s+sensor|шестерн[а-яё]*\s+потенциометр|рычаг[а-яё]*\s+(?:обратн|касает|не\s+должен)/i); if (r) f.faults.fb = src(doc, r);
    r = findPage(pages, /w\s+слишком\s+мал|(?:ниже|меньше)\s+3[,.]\d\s*мА/i); if (r) f.faults.lowI = src(doc, r);
    return f;
  }
  /* ---------- показывающий манометр ---------- */
  function extractMano(doc, pages) {
    const f = { faults: {} };
    let r = findPage(pages, /трубк[а-яё]*\s+бурдона|трубчат[а-яё]*\s+пружин|манометрическ[а-яё]*\s+пружин|сильфон|чувствительн[а-яё]+\s+элемент/i); if (r) f.principle = { src: 'Чувствительный элемент в документе: ' + src(doc, r) };
    const rg = manoRange(doc, pages); if (rg) f.range = rg;
    r = findPage(pages, /класс[а-яё]*\s+точности[^\d\n]{0,24}(\d+(?:[.,]\d+)?)/i); if (r) { const v = num(r.m[1]); if (v >= 0.1 && v <= 6) f.cls = { v, src: src(doc, r) }; }
    r = findPage(pages, /диаметр[а-яё]*\s+корпус[а-яё]*[^\d\n]{0,24}(\d{2,3})(?:[.,]\d)?\s*мм/i); if (r) { const v = num(r.m[1]); if (v >= 40 && v <= 250) f.D = { v, src: src(doc, r) }; }
    r = findPage(pages, /пульсац/i); if (r) f.faults.wear = src(doc, r);
    r = findPage(pages, /перегруз/i, /хранени|транспортир/i); if (r) f.faults.set = src(doc, r);
    return f;
  }
  const EXTRACT = { 'pdt-koplanarnyj': (d, p, t) => extract(d, p, t), 'datchik-davleniya': (d, p, t) => extract(d, p, t), 'rashodomer-uz': extractUz, 'rashodomer-vihr': extractVihr, 'rashodomer-termo': extractTermo, 'gazoanalizator': extractGaz, 'termopreobrazovatel': extractTermop, 'klapan-pozicioner': extractKlapan, 'manometr': extractMano };

  // числа из текста документа со страницами — датчики давления и разности давлений
  const NOTURL = /атмосферн|перегрузк|статическ|разрушающ|минус\s+\d|в\s+линии|line\s+pressure|%\s*(?:(?:от|of)\s+)?(?:впи|url)|\burl\s*\/|accuracy|static pressure|погрешн|влияни/i;   // это не верхний предел измерений («±0,05 % ВПИ / 1000 фунтов… для давления в линии»)
  // PDF.js может разбить inH₂O на три строки. Читаем только таблицу с известным
  // порядком колонок. Для каждой строки проверяем пару URL и LRL именно для CD.
  function cdRanges(doc, pages) {
    for (const [i, pg] of pages.entries()) {
      const t = pg.replace(/inH\s*[₂2]\s*O/gi, 'inH2O').replace(/\s+/g, ' ');
      const head = t.match(/Minimum Span.{0,140}?Upper\s*\(URL\).{0,55}?3051CD Differential/i);
      if (!head) continue;
      const table = t.slice(head.index + head[0].length).split(/Table\s+\d+\./i)[0];
      const row = /(?:^|\s)([0-5])\s+(\d+(?:[.,]\d+)?)\s*(inH2O|psi)\s*(?:\([^)]{1,22}\)\s*)?(\d+(?:[.,]\d+)?)\s*\3\s*(?:\([^)]{1,22}\)\s*)?[−–-]\s*(\d+(?:[.,]\d+)?)\s*\3\b/gi;
      const ranges = [];
      for (const m of table.matchAll(row)) {
        const min = num(m[2]), max = num(m[4]), code = m[1];
        if (min > 0 && max > min && max === num(m[5]) && !ranges.some(x => x.code === code))
          ranges.push({ code, min, max, unit: m[3], src: pageTag(doc, i) + ', 3051CD, Range ' + code });
      }
      if (ranges.length > 1) return ranges;
    }
  }

  function extract(doc, pages) {
    const f = {};
    // верхний предел измерений: «ВПИ», «верхний предел», «диапазон измерений … 0 … 250 кПа», URL
    let r = findLine(pages, /верхн[a-zа-яё0-9_]*\s+предел|(?<![а-яё])впи(?![а-яё])|\burl\b|диапазон[a-zа-яё0-9_]*\s+(измерени|перенастрой)|предел[a-zа-яё0-9_]*\s+измерени|range\s+limit|upper\s+range/i,
      new RegExp('(?:до|[–—\\-…]|\\.\\.\\.|to)\\s*(\\d[\\d\\s]*[.,]?\\d*)\\s*' + UNIT_RE, 'i'), NOTURL)
      || findLine(pages, /верхн[a-zа-яё0-9_]*\s+предел|(?<![а-яё])впи(?![а-яё])|\burl\b|предел[a-zа-яё0-9_]*\s+измерени/i, new RegExp('(\\d[\\d\\s]*[.,]?\\d*)\\s*' + UNIT_RE, 'i'), NOTURL);
    if (r) {
      const v = num(r.m[1]), u = UNITS[r.m[2].toLowerCase().replace(/\s/g, ' ').replace('см2', 'см2')] || UNITS[r.m[2].toLowerCase()];
      if (v > 0 && v < 1e6) f.url = { v, unit: u ? u[0] : r.m[2], src: `${pageTag(doc, r.i)}: «${r.line}»` };
    }
    f.cdRanges = cdRanges(doc, pages);
    if (f.cdRanges) delete f.url; // разные исполнения, ни одно не выбрано
    // питание: «10,5 … 42,4 В», «от 12 до 36 В»
    r = findLine(pages, /питани|supply|напряжени[a-zа-яё0-9_]*\s+(питан|источник)/i, /(\d{1,2}[.,]?\d?)\s*(?:[ВV]\s*)?(?:…|\.\.\.|–|—|-|до|to)\s*(\d{2}[.,]?\d?)\s*(?:В(?![а-яё])|V(?:\s*dc)?\b)/i, null, 4);
    if (r) { const a = num(r.m[1]), b = num(r.m[2]); if (a >= 5 && a < b && b <= 60) f.supply = { min: a, max: b, src: `${pageTag(doc, r.i)}: «${r.line}»` }; }
    // сопротивление нагрузки: «Rmax = 43,5 × (U − 10,5)»
    r = findLine(pages, /[rр]\s*(max|макс|н)|сопротивлени[a-zа-яё0-9_]*\s+нагрузк|load|loop resistance/i, /(\d{2,3}[.,]\d+)\s*[×x*·]?\s*\(\s*(?:[UVН][a-zа-яё0-9_]*|power supply voltage)\s*[−–-]\s*(\d{1,2}[.,]?\d*)\s*\)/i);
    if (r && f.supply && num(r.m[2]) === f.supply.min) f.rload = { k: num(r.m[1]), min: num(r.m[2]), src: `${pageTag(doc, r.i)}: «${r.line}»` };
    r = findLine(pages, /minimum of|loop resistance of|at least/i, /(\d{2,4})\s*(?:Ω|ohms?)/i);
    if (r && /communicat|hart/i.test(pages[r.i]) && /minimum of|loop resistance of|at least/i.test(r.line) && num(r.m[1]) > 0)
      f.hart = { v: num(r.m[1]), src: src(doc, r) };
    // Для таблиц с рабочим диапазоном тока берём только колонки Fail High / Fail Low.
    for (const [i, pg] of pages.entries()) {
      const table = pg.match(/Fail High\s+Fail Low\s+A\s+[^\n]{0,65}?(2[1-3](?:[.,]\d+)?)\s*mA[^\n]{0,18}?(3[.,]\d+)\s*mA/i);
      const pair = pg.match(/below\s+(3[.,]\d+)\s*mA\s+or\s+(?:to|above)\s+(2[1-3](?:[.,]\d+)?)\s*mA/i);
      const match = table || pair;
      if (!match) continue;
      f.alarm = { lo: num(match[table ? 2 : 1]), hi: num(match[table ? 1 : 2]),
        namur: /NAMUR[^\n]{0,40}\s+Output Code\s+Linear Output\s*$/i.test(pg.slice(0, match.index)),
        src: pageTag(doc, i) + ': «' + match[0].replace(/\s+/g, ' ') + '»' };
      break;
    }
    // аварийный сигнал: пара токов ниже 4 и выше 20 мА рядом со словами «авар», «alarm», «отказ», NAMUR
    const alarmKey = /авари|alarm|отказ|namur|fail|сигнализац[a-zа-яё0-9_]+\s+неисправ/i;
    for (let i = 0; i < pages.length && !f.alarm; i++) {
      const lines = pages[i].split('\n');
      for (let k = 0; k < lines.length && !f.alarm; k++) {
        if (!alarmKey.test(lines[k])) continue;
        // таблица «Уровень аварии: низкий ≤ 3,6 мА, высокий ≥ 23 мА» — числа в следующих непустых строках
        const ln = lines.slice(k, k + 12).filter(l => l.trim()).slice(0, 6).join(' ');
        if (/linear output|fail high|fail low/i.test(ln) || !/(?:мА|mA)/i.test(ln)) continue;
        const ns = (ln.match(/\d{1,2}[.,]\d{1,2}|[≥≤>]\s*\d{2}(?=\s*мА)/g) || []).map(x => num(x.replace(/[≥≤>]/, '')));
        const lo = ns.find(x => x >= 3.4 && x <= 3.95), hi = ns.find(x => x >= 20.6 && x <= 23.5);
        if (lo && hi) f.alarm = { lo, hi, namur: /namur/i.test(ln) || (lo === 3.6 && hi === 22.5), src: `${pageTag(doc, i)}: «${ln.replace(/\s+/g, ' ').trim().slice(0, 140)}»` };
      }
    }
    // демпфирование: «0 … 60 с»
    r = findLine(pages, /демпфир|damping|постоянн[a-zа-яё0-9_]+\s+времени/i, /(\d{1,2}[.,]?\d*)\s*(?:с\s*)?(?:…|\.\.\.|–|—|-|до|to)\s*(\d{1,3}[.,]?\d*)\s*(?:с(?![а-яё])|сек|s(?:econds?)?\b)/i);
    if (r) { const a = num(r.m[1]), b = num(r.m[2]); if (a >= 0 && b > a && b <= 200) f.damping = { min: a, max: b, src: `${pageTag(doc, r.i)}: «${r.line}»` }; }
    // «Значение времени выбирается из ряда: 0,045; 0,5; … 40с» — рядом (на той же или прошлой странице) демпфирование / усреднение
    if (!f.damping) for (let i = 0; i < pages.length && !f.damping; i++) {
      const m = pages[i].match(/из\s+ряда\s*:?\s*(\d+[.,]?\d*)((?:\s*;\s*\d+[.,]?\d*)+)\s*(?:с(?![а-яё])|сек)/i);
      if (!m || !/демпфир|усреднени/i.test((pages[i - 1] || '').slice(-600) + pages[i].slice(0, m.index))) continue;
      const a = num(m[1]), b = num(m[2].split(';').pop());
      const st = pages[i].lastIndexOf('\n', m.index) + 1, en = pages[i].indexOf('\n', m.index);
      if (b > a && b <= 200) f.damping = { min: a, max: b, src: `${pageTag(doc, i)}: «${pages[i].slice(st, en < 0 ? undefined : en).trim().slice(0, 140)}»` };
    }
    // минимальная шкала
    r = findLine(pages, /минимальн[a-zа-яё0-9_]+\s+(шкал|диапазон|предел)|min[a-zа-яё0-9_]*\s+span/i, new RegExp('(\\d[\\d\\s]*[.,]?\\d*)\\s*' + UNIT_RE, 'i'));
    if (r && f.url) { const v = num(r.m[1]), u = UNITS[r.m[2].toLowerCase()]; const uu = UNITS[Object.keys(UNITS).find(k => UNITS[k][0] === f.url.unit)] || null; if (v > 0 && u && uu) { const vv = v * u[1] / uu[1]; if (vv < f.url.v) f.minSpan = { v: +vv.toPrecision(4), src: `${pageTag(doc, r.i)}: «${r.line}»` }; } }
    // присоединения: к процессу и кабельный ввод (резьба)
    const thread = /(\d\/\d\s?[–-]\s?\d{2}\s?NPT|[MМ]\s?20\s?[×xх]\s?1[.,]5|G\s?1\/2|1\/2\s?NPT|1\/4\s?NPT)/i;
    r = findLine(pages, /процесс|process|технологическ[a-zа-яё0-9_]+\s+присоедин|фланц/i, thread); if (r) f.conn = { v: r.m[1].replace(/\s/g, ''), src: `${pageTag(doc, r.i)}` };
    r = findLine(pages, /кабел|conduit|электрическ[a-zа-яё0-9_]+\s+(ввод|подключ)|cable/i, thread); if (r) f.elec = { v: r.m[1].replace(/\s/g, ''), src: `${pageTag(doc, r.i)}` };
    // межосевое расстояние входов
    r = findLine(pages, /межосев|между\s+осями|center\s*-?\s*to\s*-?\s*center/i, /(\d{2,3}(?:[.,]\d)?)\s*мм/); if (r) { const v = num(r.m[1]); if (v >= 30 && v <= 90) f.A = { v, src: `${pageTag(doc, r.i)}` }; }
    if (f.cdRanges) { delete f.elec; delete f.conn; } // в перечне опций несколько резьб
    // Размер с чертежа базового фланца. Не брать ряд вариантов поворота адаптеров.
    for (const [i, pg] of pages.entries()) {
      if (!/3051C Coplanar Flange Dimensional Drawing/i.test(pg)) continue;
      const t = pg.replace(/¼/g, '1/4').replace(/½/g, '1/2').replace(/\s+/g, ' ');
      const centers = t.match(/IEC 61518\s+([\d.]+)\s*\((\d+)\)\s*(?:±[\d.]+ in\.\s*)?Connection Centers/i);
      if (centers && Math.abs(num(centers[1]) * 25.4 - num(centers[2])) < 0.5 && num(centers[2]) >= 30 && num(centers[2]) <= 90)
        f.A = { v: num(centers[2]), src: pageTag(doc, i) + ', IEC 61518, без адаптеров' };
      for (const [key, re] of [['conn', /(\d\s*\/\s*\d[–-]\d+ NPT) on Coplanar Flange/i], ['elec', /(\d\s*\/\s*\d[–-]\d+ NPT) Conduit Connection/i]]) {
        const match = t.match(re);
        if (match) f[key] = { v: match[1].replace(/\s*\/\s*/, '/'), src: pageTag(doc, i) + ', чертёж 3051C, базовый вариант' };
      }
    }
    // первичный элемент расходомера: Annubar, стабилизирующая диафрагма или обычная
    const all = pages.join('\n');
    // какой упоминается чаще (в каталоге бывают все три — тогда выбирайте во вкладке «Размеры»)
    const pes = [[0, /(?<!стабилизирующ[a-zа-яё]{0,4}\s)диафрагм|сужающ[a-zа-яё]+\s+устройств/gi], [1, /стабилизирующ[a-zа-яё]+\s+(?:измерительн[a-zа-яё]+\s+)?диафрагм|405C/gi], [2, /annubar|аннубар|осредняющ[a-zа-яё]+\s+напорн/gi]]
      .map(([v, re]) => [v, (all.match(re) || []).length, re]).sort((a, b) => b[1] - a[1]);
    if (!f.cdRanges && pes[0][1] > 0) { const q = findPage(pages, new RegExp(pes[0][2].source, 'i')); f.pe = { v: pes[0][0], n: pes[0][1], src: q ? src(doc, q) : pageTag(doc, 0) }; }
    return f;
  }

  // что нашлось — короткими строками для интерфейса
  const PE = ['диафрагма', 'стабилизирующая диафрагма', 'Annubar'], SENS = ['ИК', 'термокаталитический', 'электрохимический', 'ФИД'];
  const CONSNAME = {
    nb: v => `${v} луч.`, layout: v => v ? 'лучи в вертикальной плоскости' : 'пути друг над другом', ver: v => v ? 'раздельное исполнение' : 'компактное исполнение', conv: () => 'круглый корпус с двумя крышками',
    dl: v => `дисплей ${v} стр.`, keys: v => `клавиш ${v}`, mag: () => 'магнитные датчики', ng: v => `кабельных вводов ${v}`, housing: v => ['круглый корпус', 'цилиндр, окно сверху', 'прямоугольный корпус'][v],
    lugs: () => 'проушины', stop: () => 'стопорный винт', capk: v => v ? 'крышка сенсора' : 'насадка', conn: v => ['штуцер с резьбой', 'NPT', 'фланец с мембраной'][v], hous: v => v ? 'корпус с разъёмом' : 'двухкамерный корпус',
    ind: () => 'индикатор', ins: v => v ? 'встраиваемый датчик' : 'врезной датчик', Lp: v => `датчик ${v} мм`,
    vid: v => v ? 'термопара (ТП)' : 'термосопротивление (ТС)', ts: v => ['Pt100', 'Pt1000', '100М'][v], nw: v => `${v}-проводная схема`, tc: v => `тип ${['K', 'N', 'J'][v]}`,
    gv: v => ['гильза резьбовая', 'гильза приварная', 'гильза фланцевая'][v], ip: () => 'преобразователь в головке',
    act: v => v ? 'НО — воздух закрывает' : 'НЗ — воздух открывает', vvod: v => `ввод ${v}`,
    el: v => v ? 'сильфон' : 'трубка Бурдона', shtu: v => v ? 'осевой штуцер' : 'радиальный штуцер', ed: v => `шкала в ${v}`
  };
  function summary(a) {
    if (!a || !a.found) return [];
    const f = a.found, out = [];
    if (a.template === 'pdt-koplanarnyj' || a.template === 'datchik-davleniya') {
      if (f.cdRanges) out.push('3051CD · диапазонов на выбор ' + f.cdRanges.length);
      if (f.pe && a.template === 'pdt-koplanarnyj') out.push(`первичный элемент: ${PE[f.pe.v]}`);
      if (f.url) out.push(`ВПИ ${fmt(f.url.v)} ${f.url.unit}`);
      if (f.minSpan) out.push(`мин. шкала ${fmt(f.minSpan.v)} ${f.url.unit}`);
      if (f.supply) out.push(`питание ${fmt(f.supply.min)}–${fmt(f.supply.max)} В`);
      if (f.rload) out.push(`Rmax = ${fmt(f.rload.k)} × (U − ${fmt(f.rload.min)})`);
      if (f.alarm) out.push(`авария ${fmt(f.alarm.lo, 2)} / ${fmt(f.alarm.hi, 2)} мА`);
      if (f.damping) out.push(`демпфирование ${fmt(f.damping.min)}–${fmt(f.damping.max)} с`);
      if (f.conn && a.template === 'pdt-koplanarnyj') out.push(`присоединение ${f.conn.v}`);
      if (f.elec && a.template === 'pdt-koplanarnyj') out.push(`кабельный ввод ${f.elec.v}`);
      if (f.A && a.template === 'pdt-koplanarnyj') out.push(`межосевое ${fmt(f.A.v)} мм`);
    } else if (a.template === 'rashodomer-uz') {
      if (f.principle) out.push('принцип: время прохождения');
      if (f.formula) out.push('формула Vm');
      if (f.vmin) out.push(`скорость ${fmt(f.vmin.v)}–${fmt(f.vmax.v)} м/с`);
      if (f.tau) out.push(`пост. времени ${fmt(f.tau.min)}–${fmt(f.tau.max)} с`);
    } else if (a.template === 'rashodomer-vihr') {
      if (f.principle) out.push('принцип: f = St·v/d');
      if (f.kfac) out.push('K = N/Q');
      if (f.ranges) out.push('диапазоны скорости: ' + Object.entries(f.ranges).map(([k, r]) => `${{ liq: 'жидк.', gas: 'газ', steam: 'пар' }[k]} ${fmt(r[0])}–${fmt(r[1])}`).join(', ') + ' м/с');
      if (f.St) out.push(`St ${fmt(f.St.v, 2)}`);
    } else if (a.template === 'rashodomer-termo') {
      if (f.principle) out.push('принцип: термическая дисперсия');
    } else if (a.template === 'termopreobrazovatel') {
      if (f.lrv) out.push(`шкала ${fmt(f.lrv.v)}…${fmt(f.urv.v)} °C`);
      if (f.alarm) out.push(`авария ${fmt(f.alarm.lo, 2)} / ${fmt(f.alarm.hi, 2)} мА`);
      if (f.damp) out.push(`демпфирование ${fmt(f.damp.v)} с`);
    } else if (a.template === 'klapan-pozicioner') {
      if (f.principle) out.push('принцип позиционера');
      if (f.psup) out.push(f.psup.min !== null ? `питание ${fmt(f.psup.min)}–${fmt(f.psup.max)} бар` : `питание до ${fmt(f.psup.max)} бар`);
      if (f.stroke) out.push(`ход ${fmt(f.stroke.min)}–${fmt(f.stroke.max)} мм`);
      if (f.imin) out.push(`мин. ток ${fmt(f.imin.v, 1)} мА`);
    } else if (a.template === 'manometr') {
      if (f.range) out.push(`шкала ${fmt(f.range.lo)}…${fmt(f.range.hi)} ${f.range.unit}`);
      if (f.cls) out.push(`класс точности ${fmt(f.cls.v)}`);
      if (f.D) out.push(`корпус Ø${fmt(f.D.v)} мм`);
    } else if (a.template === 'gazoanalizator') {
      if (f.sensors.length) out.push('сенсоры: ' + f.sensors.map(i => SENS[i]).join(', '));
      if (f.range) out.push(`диапазон 0–${fmt(f.range.hi)} ${f.range.unit}`);
      for (const x of f.alarms) out.push(`${x.name} ${fmt(x.v)} %`);
      if (f.currents.nosensor) out.push(`нет связи ${fmt(f.currents.nosensor.v, 1)} мА`);
      const t = Object.entries(f.t90); if (t.length) out.push('T0,9: ' + t.map(([k, v]) => `${SENS[k]} ${fmt(v.v)} с`).join(', '));
    }
    const cons = Object.entries(f.cons || {}).filter(([k]) => CONSNAME[k]).map(([k, x]) => CONSNAME[k](x.v));
    for (let i = 0; i < cons.length; i += 2) out.push((i ? '' : 'конструкция: ') + cons.slice(i, i + 2).join(', '));   // короткими плашками — влезают в экран
    const leg = (f.parts || []).filter(x => x.n).length; if (leg) out.push(`подписей к рисункам: ${leg}`);
    const n = Object.keys(f.faults || {}).length; if (n) out.push(`неисправностей из документа: ${n}`);
    return out;
  }

  // описание прибора для 3d.html — в том же виде, что js/model3d/pribory/*.json
  const NV = 'не проверено — в тексте документа не найдено';
  function buildModel(a, rangeCode) {
    // название модели: прибор из справочника, иначе изготовитель и модель из документа («Dräger Polytron 8310»), иначе имя файла
    const f = { ...a.found };
    const range = a.template === 'pdt-koplanarnyj' && f.cdRanges?.find(r => r.code === rangeCode);
    if (range) {
      f.url = { v: range.max, unit: range.unit, src: range.src };
      f.minSpan = { v: range.min, src: range.src };
    }
    const mk = f.cons && f.cons.maker && f.cons.maker.v, md = f.cons && f.cons.model && f.cons.model.v;
    const d = a.doc, f0 = (d.device || '').trim(), fromName = f.cons && f.cons.model && f.cons.model.src === 'название документа';
    const name = f0 || (mk && md && fromName ? (low(md).includes(low(mk)) ? md : mk + ' ' + md) : d.name.trim());
    const base = {
      id: 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), v: VERSION,
      name: range ? 'Rosemount 3051CD · ' + range.code : name, revision: revision(d), rangeCode: range?.code, device: d.device || d.name, maker: (f.cons && f.cons.maker && f.cons.maker.v) || '', template: a.template, card: '', doc: d.name, docId: d.id, created: Date.now(), user: true, manual: !!a.manual,
      about: `Создано в справочнике по документу «${d.name}»${a.manual ? ' (вид прибора выбран вручную)' : ''}. Конструкция и числа — из текста документа со страницами (найдены автоматически — сверьте с документом); чего в тексте нет, помечено «не проверено». Размеры — шаблона, пока не введены вами.`,
      values: {}, faults: {}, docParts: f.parts || [], picPages: f.picPages || []
    };
    for (const [k, v] of Object.entries(f.faults || {})) base.faults[k] = { doc: v };
    for (const [k, v] of Object.entries(f.cons || {})) if (v && v.v !== undefined && v.v !== '') base.values[k] = { v: v.v, src: v.src };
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
    if (a.template === 'rashodomer-termo') return Object.assign(base, {
      isa: 'FT (предложение, в документе не указан)',
      signal: {
        principle: f.principle || { src: 'принцип теплового расходомера — в тексте не найден, не проверено' },
        vmax: { v: 40, src: 'шкала 20 мА при 40 м/с — задаёте вы (в документе — по настройке прибора), не проверено' },
        vhigh: f.vhigh || null,
        tau: f.tau ? { def: f.tau.v, src: f.tau.src } : { def: 1, src: 'демпфирование 1 с — ' + NV }
      }
    });
    if (a.template === 'termopreobrazovatel') return Object.assign(base, {
      isa: 'TE / TT (предложение, в документе не указан)',
      signal: {
        principle: f.principle || { src: 'принцип по шаблону (ТС — сопротивление, ТП — термо-ЭДС) — в тексте не найден, не проверено' },
        lrv: f.lrv || { v: 0, src: 'шкала 0…100 °C — ' + NV + '; задайте НПИ и ВПИ своего прибора' },
        urv: f.urv || { v: 100, src: 'шкала 0…100 °C — ' + NV },
        alarm: f.alarm ? Object.assign({ level: 'hi' }, f.alarm) : { hi: 21, lo: 3.6, level: 'hi', src: 'NAMUR NE 43: 21 / 3,6 мА — ' + NV },
        sat: f.sat || { hi: 20.5, lo: 3.8, src: 'NAMUR NE 43: 20,5 / 3,8 мА — ' + NV },
        damp: f.damp ? { v: f.damp.v, src: f.damp.src } : { v: 2, src: 'демпфирование 2 с — ' + NV },
        tau: { v: 30, src: 'постоянная времени гильзы 30 с — типовое, не проверено (зависит от гильзы, среды и скорости потока)' }
      }
    });
    if (a.template === 'klapan-pozicioner') {
      // давление питания: из документа — диапазон; рабочее на стенде — 2 бар в его пределах (своё — по манометру)
      if (f.psup) { const v = Math.min(f.psup.max, Math.max(f.psup.min ?? 0.5, 2)); base.values.psup = { v, src: `${f.psup.src} — допустимый диапазон; ${fmt(v)} бар — рабочее на стенде, своё по манометру` }; }
      return Object.assign(base, {
        isa: 'ZC (предложение, в документе не указан)',
        signal: {
          principle: f.principle || { src: 'принцип позиционера в тексте не найден — по шаблону, не проверено' },
          psup: f.psup || { min: null, max: null, src: 'давление питания 2 бар — ' + NV },
          stroke: f.stroke || { src: 'ход 20 мм — ' + NV },
          input: f.input || { src: 'вход 4–20 мА — ' + NV },
          imin: f.imin || { v: 3.8, src: 'минимальный ток 3,8 мА — ' + NV },
          chars: f.chars || { src: 'характеристики клапана — ' + NV }
        }
      });
    }
    if (a.template === 'gazoanalizator') {
      const sensorDef = f.sensors.length ? f.sensors[0] : 0;
      if (f.sensors.length) base.values.sensor = { v: sensorDef, src: 'сенсоры в документе: ' + f.sensors.map(i => SENS[i]).join(', ') };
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
    // показывающий манометр — расчёт js/model3d/sim/manometr.js; пределы шкалы, класс, диаметр — в параметры шаблона
    if (a.template === 'manometr') {
      const rg = f.range;
      if (rg) { base.values.Pn = { v: rg.lo, src: rg.src }; base.values.Pv = { v: rg.hi, src: rg.src }; }
      if (f.cls) base.values.kl = { v: f.cls.v, src: f.cls.src };
      if (f.D) base.values.D = { v: f.D.v, src: f.D.src };
      return Object.assign(base, {
        isa: 'PI (предложение, в документе не указан)',
        signal: {
          unit: rg ? rg.unit : 'МПа',
          lo: { v: rg ? rg.lo : 0, src: rg ? rg.src : 'нижний предел 0 — ' + NV },
          hi: { v: rg ? rg.hi : 1.6, src: rg ? rg.src : 'шкала 0…1,6 МПа — ' + NV + '; задайте пределы своего прибора во вкладке «Размеры»' },
          cls: f.cls ? { v: f.cls.v, src: f.cls.src } : { v: 1.5, src: 'класс точности 1,5 — ' + NV },
          principle: f.principle || { src: 'чувствительный элемент в тексте не назван — показано типовое устройство, не проверено' }
        }
      });
    }
    // датчик давления, датчик разности давлений / расходомер переменного перепада — один расчёт тока (js/model3d/signal.js)
    const NVt = 'не проверено — значение шаблона, в тексте документа не найдено', gauge = a.template === 'datchik-davleniya';
    const url = f.url ? f.url.v : gauge ? 1000 : 100, unit = f.url ? f.url.unit : 'кПа';
    const sup = f.supply || { min: 12, max: 36 };
    const k = f.rload ? f.rload.k : +(1000 / 23).toFixed(1);
    const ref = f.supply ? f.supply.src.split(':')[0] : 'не проверено';
    const alarmSets = f.alarm ? { doc: { name: f.alarm.namur ? 'NAMUR' : 'Из документа', lo: f.alarm.lo, hi: f.alarm.hi } } : { namur: { name: 'NAMUR NE 43', lo: 3.6, hi: 21 } };
    if (!gauge) {
      if (range) base.values.model = { v: '3051CD', src: range.src };
      if (f.A) base.values.A = { v: f.A.v, src: f.A.src };
      if (f.conn) base.values.conn = { v: f.conn.v, src: f.conn.src };
      if (f.elec) base.values.elec = { v: f.elec.v, src: f.elec.src };
      if (f.pe) base.values.pe = { v: f.pe.v, src: f.pe.src };
    }
    return Object.assign(base, {
      isa: gauge ? 'PT (предложение, в документе не указан)' : 'PDT (предложение, в документе не указан)',
      signal: {
        unit, gauge,
        url: { v: url, src: f.url ? f.url.src : `ВПИ ${url} ${unit} — ${NVt}; задайте НПИ и ВПИ своего прибора` },
        minSpan: f.minSpan ? { v: f.minSpan.v, src: f.minSpan.src } : { v: +(url / 100).toPrecision(3), src: 'минимальная шкала 1 % ВПИ — ' + NVt },
        lrv: { v: 0, src: 'настройка по умолчанию 4 мА = 0 — не проверено' },
        urv: { v: url, src: '20 мА = ВПИ — не проверено' },
        transfer: { v: 'lin', src: gauge ? 'характеристика линейная — для датчика давления обычно; корень — для расхода' : 'линейная или корень — выбираете вы' },
        damping: f.damping ? { v: Math.min(Math.max(f.damping.min, 0.5), f.damping.max), min: f.damping.min, max: f.damping.max, src: f.damping.src } : { v: 0.5, min: 0, max: 60, src: 'демпфирование 0,5 с — ' + NVt },
        alarm: { src: f.alarm ? f.alarm.src : 'уровни NAMUR NE 43 — ' + NVt, sets: alarmSets, set: Object.keys(alarmSets)[0], level: 'hi' },
        supply: { min: sup.min, max: sup.max, k, ref, hartMin: f.hart?.v ?? 250, hartSrc: f.hart?.src, src: `${f.supply ? 'питание ' + f.supply.src : 'питание 12–36 В — ' + NVt}; ${f.rload ? 'Rmax — ' + f.rload.src : 'Rmax = (U − Umin) / 23 мА — не проверено'}; для HART не менее ${f.hart ? f.hart.v + ' Ом — ' + f.hart.src : '250 Ом — не проверено'}` },
        saturation: { src: 'уровни насыщения — не проверено' },
        static: { src: gauge ? 'давление «−» — атмосфера (датчик избыточного давления); у абсолютного — вакуум' : 'предел статического давления — не проверено' }
      }
    });
  }
  // модель, созданная прежней версией разбора, пересобирается по документу: id, выбор вида вручную и введённое пользователем
  // (localStorage toir-3d-<id>) остаются
  function upgrade(m, doc) {
    if (!m || !doc || m.v > VERSION || (m.v === VERSION && m.revision === revision(doc))) return null;
    const manual = m.manual || /выбран вручную/.test(m.about || '');
    const a = analyze(doc, manual ? m.template : undefined);
    if (!a || !a.ok) return null;
    // Смена вида не должна молча переносить размеры одного шаблона на другой.
    if (a.template !== m.template || (m.rangeCode && !a.found.cdRanges?.some(r => r.code === m.rangeCode))) return null;
    const n = buildModel(a, m.rangeCode); n.id = m.id; n.created = m.created || n.created;
    return n;
  }

  const store = {
    list() { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
    save(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch (e) { return false; } },
    get(id) { return store.list().find(m => m.id === id) || null; },
    add(m) { const l = store.list().filter(x => x.id !== m.id); l.push(m); return store.save(l); },
    remove(id) { store.save(store.list().filter(x => x.id !== id)); try { localStorage.removeItem('toir-3d-' + id); localStorage.removeItem('toir-3d-pics-' + id); } catch (e) {} },
    byDoc(docId) { return store.list().find(m => m.docId === docId) || null }
  };

  window.Model3D = { BUILTIN, TEMPLATES, VERSION, analyze, summary, buildModel, upgrade, store, KEY, tplById };
})();
