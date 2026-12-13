/* ТОиР-справочник · офлайн-поиск по документам, заметкам и распознанному тексту.
   Работает без интернета и без зависимостей:
   - русский стеммер (Snowball) + «семейная» основа: калибровка / калибровать → «калибр», показывает / показания → «показ»;
     лёгкий английский стеммер: calibration / calibrating → «calibr»;
   - документ режется на фрагменты по заголовкам («4.5 …», «## …», 【…】, «Приложение А …»), иначе по страницам; колонтитулы
     и оглавление убираются; у подраздела («3.1 Отсечка») помнится раздел («3 Настройка») — по нему понятен тип подраздела;
     номера заголовков идут по порядку: пункты списков («1 Подать газ» внутри 14.1.5), строки таблиц и обрывки оглавления
     заголовками не считаются, а заголовок главы, повторённый вверху каждой страницы, выбрасывается;
   - распознанный текст (сканы, фото, картинки на страницах — doc.ocr) ищется вместе с текстом страницы; ошибки распознавания
     прощаются: слово, где кириллица перемешана с латиницей («НАRТ», «IР65»), читается в одном алфавите, а слово запроса
     находит в распознанном тексте похожее слово с ошибкой в одной-двух буквах;
   - индекс хранит и слово, и основу; запрос ищется по началу основы, числа — точно (Pt100 ≠ Pt1000, 05 = 5, 3,6 = 3.6);
     «−50 °С» находится по «минус 50» и «50 градусов»; краткое прилагательное («исправен») находится по полной форме («исправность»);
   - коды и обозначения: «Е05» кириллицей = «E05» латиницей; единица при числе не теряется («24 В»);
   - опечатки («калибравка») и неверная раскладка («rjhhtrnbhjdrf») исправляются, если исправленное слово есть в библиотеке или словаре;
   - синонимы — общий словарь движка: строка «вольтаж = напряжение = V», можно фразы: «кз = короткое замыкание»;
   - тип вопроса → тип раздела: «какое напряжение» → характеристики, «как выставить ноль» → настройка, «почему не…» → неисправности,
     «как проверить исправность» → проверка, ток вне 3,8–20,5 мА («22 мА», «3,6 мА») → неисправности и коды;
   - название прибора или изготовителя в вопросе («калибровка нуля миракс») ставит первыми фрагменты документов этого прибора:
     названием считается слово капсом или латиницей из имени файла, начала первой страницы или имени изготовителя («ООО «ЭРИС»»),
     которое в тексте документа не встречается со строчной буквы;
   - порядок выдачи: названный прибор → сколько понятий вопроса совпало (слова с общим синонимом, «ток» и «мА», — одно понятие) → подходит ли раздел
     к типу вопроса → совпало ли в заголовке раздела → своя заметка выше документа → сколько совпало всего, с глаголами
     («выставить», «поменять») → стоят ли слова рядом → BM25 (заголовок ×2).
   Файл: js/search/engine.js. В браузере: window.OfflineSearch, в Node: require('./engine'). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OfflineSearch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- русский стеммер ---------- */
  const V = 'аеиоуыэюя';
  const W = s => s.split(' ');
  const PG1 = W('в вши вшись'), PG2 = W('ив ивши ившись ыв ывши ывшись');
  const ADJ = W('ее ие ые ое ими ыми ей ий ый ой ем им ым ом его ого ему ому их ых ую юю ая яя ою ею');
  const PART1 = W('ем нн вш ющ щ'), PART2 = W('ивш ывш ующ'), REFL = W('ся сь');
  const VERB1 = W('ла на ете йте ли й л ем н ло но ет ют ны ть ешь нно');
  const VERB2 = W('ила ыла ена ейте уйте ите или ыли ей уй ил ыл им ым ен ило ыло ено ят ует уют ит ыт ены ить ыть ишь ую ю');
  const NOUN = W('а ев ов ие ье е иями ями ами еи ии и ией ей ой ий й иям ям ием ем ам ом о у ах иях ях ы ь ию ью ю ия ья я');
  // словообразовательные хвосты, которые срезаются у основы по очереди: регулировани → регулиров → регулир → регул
  const DERIV = W('ировани ывани ивани овани ирова ыва ива ова ени ани ател ител тел ир ов ен ан').sort((a, b) => b.length - a.length);

  // служебные слова вопроса: сами по себе не ищутся
  const STOP = new Set(W('как где что чтобы для на в во и или с со по к ко от до из у о об при это этот эта эти не ли же бы а но ' +
    'мне я можно нужно надо сделать какой какая какое какие каким каких какую каков какова каково каковы который которая которое которые ' +
    'то там тут еще ещё почему зачем сколько часто ну вот если когда чем чего кто куда откуда либо есть был была было были будет так также тоже ' +
    'уже все всё всех всем весь вся мой моя мое мои наш свой его ее их он она оно они мы вы ты очень просто вообще сейчас теперь потом опять снова ' +
    'делать делает сделал сделали проводить проводят проводится провести выполнять выполнить выполняют производить произвести осуществлять '));
  const EN_STOP = new Set(W('the a an of to in on at by for from with and or is are be how what why when where which do does can i my it this that'));

  // предлоги места и времени: в ответе они часто есть («перед калибровкой», «после монтажа»), поэтому ищутся, но только целиком
  // («перед» не находит «передачу»); «без X» — см. groups
  const PREP = new Set(W('перед после через между без прежде'));
  const FAULT = new Set(W('не нет почему ошибка ошибку сбой неисправность неисправен поломка'));   // вопрос про неисправность
  // глагол в неопределённой форме («поменять», «выставить», «войти») — действие, а не предмет вопроса: весит меньше
  const NOT_VERB = new Set(W('сеть путь суть нить ртуть печать мощь'));
  const isInfinitive = t => t.length >= 5 && !NOT_VERB.has(t) && /(ть|ться|чь|чься|йти|йтись)$/.test(t) && !/сть$/.test(t);
  const FAULT_ALTS = W('неисправн устранен ошибк сбой сбоя сбои сбое отсутств');

  function regions(w) {
    let rv = w.length, r1 = w.length, r2 = w.length;
    for (let i = 0; i < w.length; i++) if (V.includes(w[i])) { rv = i + 1; break; }
    for (let i = 1; i < w.length; i++) if (!V.includes(w[i]) && V.includes(w[i - 1])) { r1 = i + 1; break; }
    for (let i = r1 + 1; i < w.length; i++) if (!V.includes(w[i]) && V.includes(w[i - 1])) { r2 = i + 1; break; }
    return [rv, r2];
  }
  function among(w, rv, g1, g2) {
    let best = '';
    for (const s of g1.concat(g2)) if (s.length > best.length && w.endsWith(s) && w.length - s.length >= rv) best = s;
    if (!best) return null;
    if (g1.includes(best)) {
      const p = w.length - best.length - 1;
      return p >= rv && 'ая'.includes(w[p]) ? w.slice(0, -best.length) : null;
    }
    return w.slice(0, -best.length);
  }
  function stem(word) {
    let w = word.toLowerCase().replace(/ё/g, 'е');
    if (!/[а-я]/.test(w)) return w;
    const [rv, r2] = regions(w);
    let r = among(w, rv, PG1, PG2);
    if (r !== null) w = r;
    else {
      r = among(w, rv, [], REFL); if (r !== null) w = r;
      r = among(w, rv, [], ADJ);
      if (r !== null) { w = r; r = among(w, rv, PART1, PART2); if (r !== null) w = r; }
      else { r = among(w, rv, VERB1, VERB2); if (r === null) r = among(w, rv, [], NOUN); if (r !== null) w = r; }
    }
    if (w.endsWith('и') && w.length - 1 >= rv) w = w.slice(0, -1);
    for (const s of ['ость', 'ост']) if (w.endsWith(s) && w.length - s.length >= r2) { w = w.slice(0, -s.length); break; }
    for (const s of ['ейше', 'ейш']) if (w.endsWith(s) && w.length - s.length >= rv) { w = w.slice(0, -s.length); break; }
    if (w.endsWith('нн') && w.length - 2 >= rv) w = w.slice(0, -1);
    else if (w.endsWith('ь') && w.length - 1 >= rv) w = w.slice(0, -1);
    return w;
  }
  // английские окончания: calibration / calibrating / calibrated → calibr…, connection → connect
  const EN_SUF = W('ations ation ments ment ings ing ions ion ers ies es ed er s e');
  function enStem(w) {
    if (w.length <= 4) return w;
    for (const s of EN_SUF) if (w.endsWith(s) && w.length - s.length >= 4) return w.slice(0, -s.length);
    return w;
  }
  // «семейная» основа: общее начало для слов одной семьи, по нему ищется запрос
  function family(word) {
    const w = word.toLowerCase().replace(/ё/g, 'е');
    if (!/[а-я]/.test(w)) return /^[a-z]+$/.test(w) ? enStem(w) : w;
    if (/[иы]в$/.test(w)) return w;                        // обрыв, разрыв, залив — существительные, а не деепричастия
    let s = stem(w);
    if (s.length <= 2 || (s.length === 3 && w.endsWith('й'))) return w;   // сбой → «сбо», слой → «сло» — слишком широко
    if (s.length >= 6 && /[вйд]к$/.test(s)) s = s.slice(0, -1);   // калибровк(а) → калибров, настройк(а) → настрой, зарядк(а) → заряд
    if (s.length >= 6 && s.endsWith('й')) s = s.slice(0, -1);      // настрой → настро
    for (let again = true; again;) {
      again = false;
      for (const d of DERIV) if (s.endsWith(d) && s.length - d.length >= (d.length <= 2 ? 5 : 4)) { s = s.slice(0, -d.length); again = true; break; }
    }
    return /[ая]$/.test(s) && s.length >= 5 ? s.slice(0, -1) : s;   // включа(ется) → включ(ение)
  }

  /* ---------- слова и алфавиты ---------- */
  // Буквы, одинаковые на вид. Распознавание (и спешка при наборе) путает их внутри слова: «НАRТ», «IР65», «РукоВОдство».
  // Слово, где есть буквы обоих алфавитов, переводится в тот алфавит, чьи «свои» буквы в нём есть.
  const L2C = { A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У', a: 'а', c: 'с', e: 'е', k: 'к', o: 'о', p: 'р', x: 'х', y: 'у' };
  const C2L = { 'і': 'i', 'І': 'I' }; for (const k of Object.keys(L2C)) C2L[L2C[k]] = k;
  function unify(w) {
    let lat = 0, cyr = 0, latOwn = 0, cyrOwn = 0;
    for (const ch of w) {
      const c = ch.charCodeAt(0);
      if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) { lat++; if (!L2C[ch]) latOwn++; }
      else if (c >= 0x400 && c <= 0x4ff) { cyr++; if (!C2L[ch]) cyrOwn++; }
    }
    if (!lat || !cyr) return w;
    if (!latOwn) return w.replace(/[A-Za-z]/g, ch => L2C[ch] || ch);
    if (!cyrOwn) return w.replace(/[Ѐ-ӿ]/g, ch => C2L[ch] || ch);
    return w;
  }
  // Распознанный текст перед сохранением: один алфавит в слове, ноль и тройка между русскими буквами — «о» и «з» («т0к» → «ток»).
  function cleanOcr(text) {
    return String(text || '')
      .replace(/\p{L}+/gu, unify)
      .replace(/([А-Яа-яЁё])([03])(?=[А-Яа-яЁё])/g, (m, a, d) => a + (a === a.toUpperCase() ? (d === '0' ? 'О' : 'З') : (d === '0' ? 'о' : 'з')))
      .replace(/[ \t]+/g, ' ');
  }
  // Сдвинутая кириллица. В части PDF у шрифта испорчена таблица ToUnicode, и pdf.js (как и pdftotext) отдаёт русские буквы,
  // сдвинутые на −0x1D6: «Ɋɭɤɨɜɨɞɫɬɜɨ» вместо «Руководство» (А…я → U+023A…U+0279, Ё → U+022B, ё → U+027B — латиница
  // расширенная-B и знаки IPA); латиница, цифры и знаки при этом целые. Документ признаётся сдвинутым, только если таких букв
  // много (от 100) и после обратного сдвига они похожи на русский текст: гласных 30–60 % и почти в каждом слове от трёх букв
  // есть гласная. Отдельные знаки IPA в английском тексте («ə», «ɪ», «ɛ») под это не подходят: их мало, и после сдвига
  // получаются «Я», «р», «б» — без гласных. Тогда сдвигаются обратно все такие буквы документа.
  const CYR_SHIFT = 0x1D6, SHIFTED = /[ȫȺ-ɹɻ]/g, SHIFTED_WORD = /[ȫȺ-ɹɻ]{3,}/g;
  const unshift = s => s.replace(SHIFTED, ch => String.fromCharCode(ch.charCodeAt(0) + CYR_SHIFT));
  function shiftedCyr(texts) {
    let n = 0, vow = 0, words = 0, voiced = 0;
    for (const raw of texts || []) {
      if (typeof raw !== 'string') continue;
      const t = raw.match(SHIFTED); if (!t) continue;
      n += t.length; for (const ch of unshift(t.join(''))) if ('аеиоуыэюяАЕИОУЫЭЮЯЁё'.includes(ch)) vow++;
      for (const w of raw.match(SHIFTED_WORD) || []) { words++; if (/[аеиоуыэюяё]/i.test(unshift(w))) voiced++; }
    }
    return n >= 100 && vow >= n * 0.3 && vow <= n * 0.6 && words > 0 && voiced >= words * 0.9;
  }
  // текст документа со сдвинутой кириллицей — обратно в кириллицу; остальные документы не меняются (тот же объект)
  function fixShiftedCyr(doc) {
    if (!doc || !Array.isArray(doc.pages) || !shiftedCyr(doc.pages)) return doc;
    return Object.assign({}, doc, { pages: doc.pages.map(p => (typeof p === 'string' ? unshift(p) : p)) });
  }

  const TOK = /°\s?[CСcсFf]?|\p{L}+|\p{N}+/gu;     // «°С» и «°» — отдельное слово «градус»
  function tokenize(text) {
    const out = []; let m; TOK.lastIndex = 0;
    while ((m = TOK.exec(text))) {
      const w = m[0];
      if (w[0] === '°') { out.push({ t: 'градус', s: m.index, e: m.index + w.length, up: false }); continue; }
      const u = unify(w);
      out.push({ t: u.toLowerCase().replace(/ё/g, 'е'), s: m.index, e: m.index + w.length, up: u.length >= 2 && u === u.toUpperCase() && u !== u.toLowerCase() });
    }
    return out;
  }
  const isNum = t => /^\d+$/.test(t);
  // минус перед числом: «−50 °С», «(-40)»; «4-20» и «Е-01» — не минус
  const minusAt = (txt, tk) => { const a = txt[tk.s - 1], b = tk.s > 1 ? txt[tk.s - 2] : ' '; return (a === '−' || a === '-' || a === '–') && !/[\p{L}\p{N}]/u.test(b); };

  /* ---------- коды, единицы, раскладка ---------- */
  // буквы, одинаковые на вид: «Е05» кириллицей и «E05» латиницей — один код
  const CYR = 'авекмнорстух', LAT = 'abekmhopctyx';
  function homo(t) {
    if (t.length > 3) return null;
    if ([...t].every(c => CYR.includes(c))) return [...t].map(c => LAT[CYR.indexOf(c)]).join('');
    if ([...t].every(c => LAT.includes(c))) return [...t].map(c => CYR[LAT.indexOf(c)]).join('');
    return null;
  }
  // единица сразу после числа: «24 В», «20 мА», «30 с»; однобуквенные засчитываются только рядом с числом
  const UNITS = new Map();
  for (const g of ['в v', 'а a', 'ма ma', 'мка', 'мв mv', 'кв kv', 'ом ohm ω', 'ком kohm', 'гц hz', 'кгц khz', 'мгц mhz', 'вт w', 'квт kw',
    'па pa', 'кпа kpa', 'мпа mpa', 'бар bar', 'мбар mbar', 'psi', 'мм mm', 'см cm', 'м m', 'с s c', 'мс ms', 'мин min', 'ч h']) {
    const set = W(g); for (const u of set) UNITS.set(u, set);
  }
  const EN_KEYS = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`", RU_KEYS = 'йцукенгшщзхъфывапролджэячсмитьбюё';
  function dist(a, b, max) {   // расстояние Дамерау — Левенштейна с отсечкой
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = null, p1 = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        cur[j] = v; if (v < low) low = v;
      }
      if (low > max) return max + 1;
      p2 = p1; p1 = cur;
    }
    return p1[b.length];
  }
  // Буквы, которые распознавание путает между собой (похожи начертанием). В коротких словах прощается только такая замена:
  // «калнбр» ~ «калибр» (н/и), но «повер» ≠ «потер» (в/т не путаются) — иначе «потеря» находила бы «поверхность».
  const LOOKALIKE = new Set(W('ин нп ип ий шщ цщ ес ос оа ад лп лм рп ьъ ьы вз зэ тг уч кх жх ыь ъь пл мл сз').flatMap(p => [p, p[1] + p[0]]));
  function ocrDist(a, b, max, strict) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p1 = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) {
        const x = a[i - 1], y = b[j - 1], sub = x === y ? 0 : !strict || LOOKALIKE.has(x + y) ? 1 : 2;
        const v = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + sub);
        cur[j] = v; if (v < low) low = v;
      }
      if (low > max) return max + 1;
      p1 = cur;
    }
    return p1[b.length];
  }
  const swapped = (a, b) => { for (let i = 0; i + 1 < a.length; i++) if (a[i] !== b[i]) return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); return false; };
  function lowerBound(list, x) { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] < x) lo = m + 1; else hi = m; } return lo; }

  /* ---------- тип вопроса и тип раздела ---------- */
  const INTENTS = [
    ['spec', 'характеристики', 'какой какая какое какие каким каких какую каков какова каково каковы сколько максимальн минимальн допустим номинальн характеристик specification'],
    ['wiring', 'подключение и монтаж', 'подключ подсоедин присоедин схем клемм распиновк распайк провод кабел заземл монтаж смонтир установ wiring wire connect terminal ground install mount'],
    ['setup', 'настройка и калибровка', 'настро настраив калибр откалибр выстав задат задать установ измен помен перенастр сброс сбрас обнул возврат меню пароль ноль нол нул диапазон шкал демпф корректир подстр автонастр автокалибр zero trim calibr reset restore setup config rerange damping menu password'],
    ['codes', 'коды ошибок', 'код кода коды ошибк означа значит расшифр error err alarm'],
    ['fault', 'неисправности', 'не нет почему неисправ поломк отказ авари диагност сбой сбоя обрыв замыкан кз утечк течь перегрев плава скач раскач нестабильн дрейф завис мига пропада потер врет завыш заниж зашкал замерз обмерз засор забил налип отрицательн troubleshoot fault problem unstable stuck'],
    ['check', 'проверка исправности', 'провер исправн исправен работоспособ выяв убед тестир самодиагност check'],
    ['service', 'обслуживание и поверка', 'обслуживан периодичн часто чистк чист очист продув поверк межповерочн maintenance clean'],
    ['safety', 'безопасность', 'безопасн опасн safety']
  ].map(([id, name, cues]) => ({ id, name, cues: W(cues) }));
  const SECTIONS = [
    ['spec', /характеристик|технические данные|технических данных|основные параметры|основные данные|specification|technical data/],
    ['wiring', /подключени|подключать|соединени|монтаж|схема|клемм|электрическ|место установки|wiring|connection|installation|mounting|terminal/],
    ['setup', /настройк|калибровк|корректировк|подстройк|конфигур|меню|программирован|диапазон|демпф|нул[яьюе]|сброс|заводск|возврат|паролем|пароль|поверк|автонастройк|zero|trim|range|calibrat|setup|configur|menu|damping|reset|password/],
    ['codes', /код[аы]? ошиб|коды|ошибк|сообщени|error|alarm/],
    ['fault', /неисправн|отказ|ремонт|устранени|диагностик|troubleshoot|fault|diagnos|задаваемые вопросы|faq|проблем/],
    ['check', /проверк|тестирован|работоспособн|(^|[^е])исправност|самодиагност|self-test|check/],   // «неисправности» — не проверка
    ['service', /обслуживан|поверк|периодичн|maintenance|cleaning/],
    ['safety', /безопасн|safety|warning|предупрежд/]
  ];
  // заголовок из распознанного текста бывает с ошибкой («Ненсправности», «Примые участки»): слова заголовка сверяются
  // с ключевыми словами типов с точностью до одной буквы
  const TYPE_WORDS = [['spec', 'характеристик'], ['wiring', 'подключени монтаж схема клеммы'],
    ['setup', 'настройк калибровк корректировк диапазон демпфирован пароль'], ['codes', 'ошибок ошибки сообщени'],
    ['fault', 'неисправн устранени диагностик ремонт'], ['check', 'проверк тестирован работоспособн'], ['service', 'обслуживан поверк периодичност'],
    ['safety', 'безопасност']].map(([id, w]) => [id, W(w)]);
  function sectionTypes(title, ocr) {
    const t = title.toLowerCase().replace(/ё/g, 'е'), out = SECTIONS.filter(([, re]) => re.test(t)).map(([id]) => id);
    if (ocr) for (const w of t.match(/[а-я]{6,}/g) || []) for (const [id, keys] of TYPE_WORDS)
      if (!out.includes(id) && keys.some(k => w.length >= k.length - 1 && dist(k, w.slice(0, k.length), 1) <= 1)) out.push(id);
    return out;
  }
  const CODE = /(^|[^\p{L}\d])\p{L}{1,4}[-\s]?\d{1,3}(?![\p{L}\d])/u;
  const MILLIAMP = /(\d+(?:[.,]\d+)?)\s*(?:ма|мa|mа|ma)(?![\p{L}])/giu;
  function detectIntents(toks, q, caps) {
    const found = new Set(), content = toks.filter(x => !STOP.has(x.t) && !EN_STOP.has(x.t));
    for (const tk of toks) {
      const t = tk.t, stop = STOP.has(t) || EN_STOP.has(t);
      if (t === 'то') { if (tk.up && !caps) found.add('service'); continue; }   // «ТО» — техническое обслуживание
      for (const it of INTENTS) if (it.cues.some(c => (stop ? t === c : t.startsWith(c)))) found.add(it.id);
    }
    if (CODE.test(q) && content.length <= 2) found.add('codes');                // вопрос — один код: «Е05», «E-07»
    // ток вне рабочих 3,8–20,5 мА — это сигнал аварии или обрыва: ищем неисправности и коды
    for (const m of q.matchAll(MILLIAMP)) { const v = parseFloat(m[1].replace(',', '.')); if (v < 3.8 || v > 20.5) { found.add('fault'); found.add('codes'); } }
    return INTENTS.filter(it => found.has(it.id)).map(it => ({ id: it.id, name: it.name }));
  }

  /* ---------- документ → фрагменты ---------- */
  const HEAD = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+([A-ZА-ЯЁ][^.!?:;,]{1,70})$/u;
  const MDHEAD = /^#{1,6}\s+(.{2,120})$/u;              // «## Заголовок»: так помечены строки крупным шрифтом из PDF и заголовки в TXT/MD
  // распознанный текст: номер раздела без пробела («2.2Монтаж»), скобки подзаголовка читаются как «[Зарядка)»
  const HEAD_OCR = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?([A-ZА-ЯЁ][a-zа-яёА-ЯЁ]{2,}[^.!?:;,]{0,68})$/u;
  // раздел-перечень кодов («## 9. Перечень кодов», «Коды ошибок»): строки «57 Контур…» под ним — строки таблицы, не заголовки
  const CODES_TITLE = /(^|[^\p{L}])(код|коды|кодов|ошибк|ошибок|неисправност|сообщени|диагностик|error|alarm|fault|diagnos)/iu;
  // номер после текста, как его отдаёт pdf.js у части английских руководств: «Spare parts10.2.», «Auto / Manual8.4.»;
  // через пробел — только номер с точкой («Spare parts 10.2.»); в тексте до номера цифр нет: «Коды 14/15 имеют приоритет перед
  // 8/ 9/ 10/ 11.» и «Код 22 имеет приоритет перед кодом 14.» — примечания, а не заголовки
  const HEAD_TAIL = /^([A-ZА-ЯЁ][^.!?:;,\d/]{1,80}?)(\s?)(\d{1,2}(?:\.\d{1,2}){0,3})\.$/u;
  const SUB = /^[【\[]\s*([^】\])]*[А-Яа-яЁё][^】\])]*)[】\])]/u;
  const SUB_OCR = /^[【\[{]\s*([А-ЯЁA-Z][^】\]})]{2,60}?)\s*[】\]})]?$/u;     // «{Клапан не перемещается]», «[Автоколебания» без скобки
  // «Приложение А. Сертификат…», «ПРИЛОЖЕНИЕ Б (обязательное)», «Приложение 1 Схемы»; «Приложение Б содержит…» — текст, а не заголовок
  const APPENDIX = /^(?:ПРИЛОЖЕНИЕ|Приложение)\s+(?:[А-ЯЁA-Z]\d?|\d{1,2})(?:\s*[.)]|\s*$|\s+[(«"А-ЯЁA-Z])/u;
  const isAppendix = l => l.length <= 110 && APPENDIX.test(l) && !/[.:;,]$/.test(l);
  // Не заголовок раздела, хотя набрано крупно или с номером: предупреждение («ВНИМАНИЕ!», «W Предупреждение», «CAUTION») —
  // блок внутри текущего раздела; шаг («1. Нажмите…», «2) При необходимости нажмите M») и пункт списка; продолжение фразы
  // (со строчной буквы) или целый абзац длиннее 90 знаков.
  const WARN = /^(?:W\s?)?(?:внимание|осторожно|предостережение|примечание|примечания|предупреждение|опасно|важно|warning|caution|note|notice|danger|important)(?![\p{L}])/iu;
  const IMPER = /(^|\s)[А-ЯЁа-яё]{2,}(?:ите|йте|ьте)(?![\p{L}])/u;
  function notHeading(line, numbered) {
    const t = line.replace(/^\d{1,2}(?:\.\d{1,2}){0,3}[.)]?\s*/, '');
    if (WARN.test(t) && t.length <= 40) return true;
    if (/^[•●▪■◦·*–—-]\s/.test(line)) return true;
    if (/^\d{1,2}[.)]\s/.test(line) && IMPER.test(t.split(/\s+/).slice(0, 4).join(' '))) return true;
    if (!numbered && (/^\p{Ll}/u.test(t) || line.length > 90)) return true;
    return false;
  }
  const TOC = /(\.\s?){5,}|…{2,}|_{5,}/;
  const MAX_CHUNK = 1400, PART = 900;

  // страницы → строки {l, o}: o — строка из распознанного текста (doc.ocr), а не из текста страницы
  const linesOf = s => String(s || '').split(/\r?\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // Колонтитул у края страницы: строка среди трёх первых или трёх последних (номера страниц не считаются), которая с точностью
  // до порядка слов и чисел («Октябрь 2025 Rosemount 3051» и «Rosemount 3051 Октябрь 2025» на чётных и нечётных страницах)
  // стоит у края ещё хотя бы на двух страницах; в строке не меньше двух слов, одно — от четырёх букв («Рисунок 61» — подпись,
  // а не колонтитул). Первое вхождение сохраняется — это может быть сам заголовок главы («16 Корректировка нуля…»), который
  // потом повторяется вверху страниц; кроме строк с адресом сайта или годом («Октябрь 2025 Rosemount 3051», «www.Emerson.com»).
  // Крупный нумерованный заголовок («## 9. Перечень кодов») колонтитулом не бывает, даже если вверху страниц те же слова.
  const edgeKey = l => l.replace(/^#+\s*/, '').toLowerCase().replace(/ё/g, 'е').match(/\p{L}+/gu);
  // У «Приложение К1», «Приложение К2», «ПРИЛОЖЕНИЕ К3» ключ свой (с буквой и номером): разные приложения — не колонтитул.
  function edgeDrop(pl) {
    const edges = pl.map(ls => { const idx = ls.map((x, k) => k).filter(k => !/^[\d\s\-–—/]{1,9}$/.test(ls[k].l)); return new Set(idx.slice(0, 3).concat(idx.slice(-3))); });
    const cnt = new Map(), keyAt = pl.map((ls, i) => new Map());
    pl.forEach((ls, i) => { const seen = new Set(); for (const k of edges[i]) { const w = edgeKey(ls[k].l); if (!w || w.length < 2 || !w.some(x => x.length >= 4) || ls[k].l.length > 120 || /^#+\s*\d{1,2}(\.\d{1,2})*\.?\s/.test(ls[k].l)) continue; const key = isAppendix(ls[k].l) ? ls[k].l.toLowerCase().replace(/\s+/g, ' ') : w.sort().join(' '); keyAt[i].set(k, key); if (!seen.has(key)) { seen.add(key); cnt.set(key, (cnt.get(key) || 0) + 1); } } });
    const kept = new Set();
    return pl.map((ls, i) => ls.filter((x, k) => {
      const key = keyAt[i].get(k); if (!key || cnt.get(key) < 3) return true;
      if (!kept.has(key) && !/www|@|©|http|(^|\D)(19|20)\d\d(\D|$)/i.test(x.l)) { kept.add(key); return true; }
      kept.add(key); return false;
    }));
  }
  function cleanLines(pl) {
    const key = x => x.l.replace(/\d+/g, '#'), cnt = new Map();
    if (pl.length >= 3) for (const ls of pl) for (const k of new Set(ls.map(key))) cnt.set(k, (cnt.get(k) || 0) + 1);
    const thr = Math.max(3, Math.ceil(pl.length * 0.5));
    if (pl.length >= 3) pl = edgeDrop(pl);
    return pl.map(ls => ls.filter((x, k) =>
      !(/^[\d\s\-–—/]{1,9}$/.test(x.l) && (k < 2 || k >= ls.length - 2)) &&     // номер страницы — у края; внутри страницы это номер кода («50»)
      !TOC.test(x.l) &&                                                          // строка оглавления
      !(k > 0 && k + 1 < ls.length && x.l.length < 120 && TOC.test(ls[k - 1].l) && TOC.test(ls[k + 1].l)) &&   // её перенос: «18.6 Очистка … (для»
      !(pl.length >= 3 && x.l.length < 120 && (cnt.get(key(x)) || 0) >= thr)));   // колонтитул
  }
  // Текст картинки встаёт на своё место среди строк страницы (doc.ocrAt — сколько строк страницы выше картинки), иначе в конец.
  // o: 1 — распознанная страница (скан, фото): заголовки ищутся; 2 — подписи на картинке: это не заголовки разделов.
  function docLines(doc) {
    const pages = doc.pages || [], ocr = doc.ocr || [], n = Math.max(pages.length, ocr.length), out = [], plan = doc.ocrPlan || [], at = doc.ocrAt || [];
    for (let i = 0; i < n; i++) {
      const raw = String(pages[i] || '').split(/\r?\n/), k = Number.isInteger(at[i]) ? Math.max(0, Math.min(at[i], raw.length)) : raw.length;
      const fig = plan.some(j => j.p === i && j.kind === 'figure') ? 2 : 1;
      out.push(linesOf(raw.slice(0, k).join('\n')).map(l => ({ l, o: 0 })).concat(linesOf(ocr[i]).map(l => ({ l, o: fig })), linesOf(raw.slice(k).join('\n')).map(l => ({ l, o: 0 }))));
    }
    return cleanLines(out);
  }
  function joinLines(ls) {
    let out = '';
    for (const l of ls) {
      if (!out) out = l;
      else if (/[а-яё]-$/.test(out) && /^[а-яё]/.test(l)) out = out.slice(0, -1) + l;   // пере-нос
      else out += '\n' + l;
    }
    return out;
  }
  // номера заголовков сравниваются как в оглавлении: 14 < 14.1 < 14.1.5 < 14.2 < 15
  function numLess(a, b) { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i]; return a.length < b.length; }
  // Нумерованные заголовки идут по порядку. Из строк вида «номер Текст» берётся самая длинная возрастающая цепочка номеров
  // (следующая глава — не дальше чем через четыре); заголовок, под которым есть текст, весит вдвое больше строки без текста
  // (оглавление). Пункты списков («1 Подать газ» внутри 14.1.5), строки таблиц («5 CurrentGas …») и обрывки оглавления
  // в цепочку не попадают и остаются текстом. Строка, такая же, как принятый заголовок, в начале страницы — колонтитул главы
  // («16 Корректировка нуля…» вверху каждой страницы главы 16): она выбрасывается, и шаги 16.1 на следующей странице остаются в 16.1.
  // Ответ: «страница:строка» → найденный заголовок, null — текст, 'drop' — колонтитул.
  // Главы с римскими номерами («I. Краткое описание», «II. Монтаж», «III. Установка параметров»), под которыми нумерация
  // разделов начинается заново («1. Проектирование трубопроводов» во II): номер раздела считается вместе с номером главы
  // (II.1 идёт после I.8), раздел помнит свою главу (h.romT). Так — если в документе не меньше двух таких глав.
  const ROMAN = /^(I{1,3}|IV|VI{0,3}|IX|X)\.\s*([A-ZА-ЯЁ][^.!?:;,]{1,70})$/u;
  const ROMAN_V = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
  function headPlan(pages) {
    const cands = []; let total = 0, inCodes = false;
    const romSeen = new Set(); pages.forEach(ls => ls.forEach(x => { if (x.o !== 2) { const r = ROMAN.exec(x.l.replace(/^#+\s*/, '').trim()); if (r) romSeen.add(r[1]); } }));
    const roman = romSeen.size >= 2; let rom = 0, romT = '';
    pages.forEach((ls, i) => ls.forEach((x, j) => {
      const g = total++;
      if (x.o === 2) return;
      const md = MDHEAD.exec(x.l), line = md ? md[1].trim() : x.l;
      // после крупного заголовка списка кодов («9. Перечень кодов», «Коды ошибок») строки «57 Контур регулирования…» —
      // строки таблицы, а не разделы; список кончается на следующем крупном заголовке
      if (md) inCodes = CODES_TITLE.test(line);
      else if (inCodes && /^\d{1,3}\*?\s/.test(line)) return;
      const r = roman ? ROMAN.exec(line) : null;
      if (r) {
        rom = ROMAN_V[r[1]]; romT = r[1] + '. ' + r[2].trim();
        cands.push({ key: i + ':' + j, j, g, h: [line, r[1] + '.', r[2]], num: [rom], t: romT.toLowerCase() }); return;
      }
      // крупный «## 7. Описание единицы измерения расхода:» — заголовок и с двоеточием в конце
      let h = HEAD.exec(line) || (x.o ? HEAD_OCR.exec(line) : null) || (md && /:$/.test(line) ? HEAD.exec(line.slice(0, -1).trim()) : null);
      if (!h) { const t = HEAD_TAIL.exec(line); if (t && (!t[2] || t[3].includes('.'))) h = [line, t[3], t[1].trim()]; }
      // номер с ведущим нулём в части («3.01.10», «2.02.01») — код меню или параметра, а не номер раздела
      if (h && (/(^|\.)0\d/.test(h[1]) || notHeading(line, true))) return;
      if (h && roman) h.romT = romT;
      if (h) cands.push({ key: i + ':' + j, j, g, h, num: (roman ? [rom] : []).concat(h[1].split('.').map(Number)), t: (h[1] + ' ' + h[2].trim()).toLowerCase() });
    }));
    const n = cands.length, keep = new Set();
    // строка оглавления с номером страницы в конце («12.2 Измерение тремя лучами 53») весит совсем мало
    cands.forEach((c, k) => { c.w = /\s\d{1,3}$/.test(c.h[2].trim()) && c.h[2].trim().split(/\s+/).length >= 3 ? 0.25 : (k + 1 < n ? cands[k + 1].g : total) - c.g > 1 ? 2 : 1; });
    if (n > 3000) cands.forEach(c => keep.add(c.key));
    else {
      const best = [], prev = [];
      for (let k = 0; k < n; k++) {
        best[k] = cands[k].w; prev[k] = -1;
        for (let m = 0; m < k; m++) {   // при равенстве — более ранний: настоящий заголовок главы, а не её колонтитул
          const a = cands[m].num, b = cands[k].num;
          const d = roman && a[0] === b[0] && a.length > 1 ? 1 : 0;   // в той же римской главе — по номеру раздела
          if (best[m] + cands[k].w > best[k] && (b[d] || 0) - (a[d] || 0) <= 4 && numLess(a, b)) { best[k] = best[m] + cands[k].w; prev[k] = m; }
        }
      }
      let end = -1; for (let k = 0; k < n; k++) if (end < 0 || best[k] >= best[end]) end = k;
      for (let k = end; k >= 0; k = prev[k]) keep.add(cands[k].key);
    }
    const kept = new Set(cands.filter(c => keep.has(c.key)).map(c => c.t)), plan = new Map();
    for (const c of cands) plan.set(c.key, keep.has(c.key) ? c.h : c.j < 3 && kept.has(c.t) ? 'drop' : null);
    return plan;
  }
  function chunkDocument(doc) {
    const pages = docLines(doc), plan = headPlan(pages);
    const parts = [], nums = new Map(); let cur = null, heads = 0, lastNum = '';
    // раздел, под которым до следующей страницы нет текста (только рисунки или схемы), остаётся отдельным фрагментом без текста
    const open = (title, sub, p, parent) => {
      if (cur && cur.lines.length) parts.push(cur);
      else if (cur && cur.title && cur.p && p > cur.p) parts.push({ ...cur, last: p - 1 });
      cur = { title, sub, lines: [], p, parent: parent || '' };
    };
    pages.forEach((ls, i) => ls.forEach((x, j) => {
      const pk = plan.get(i + ':' + j);
      if (pk === 'drop') return;                                               // колонтитул главы
      const l = x.l, mdr = x.o === 2 ? null : MDHEAD.exec(l), line = mdr ? mdr[1].trim() : l;
      // «## …» на всю ширину строки без точки в конце, а следующая строка — со строчной буквы: это абзац, набранный крупно, а не заголовок
      const para = mdr && line.length >= 65 && !/[.:!?]$/.test(line) && ls[j + 1] && /^(?:#+\s*)?\p{Ll}/u.test(ls[j + 1].l);
      const md0 = mdr && !para && !(pk === undefined && notHeading(line, false)) ? mdr : null;
      // номер не по порядку — пункт списка или строка таблицы; «## Приложение 1» — приложение, а не подзаголовок
      const h = pk || null, app = !h && pk === undefined && x.o !== 2 && isAppendix(line), md = pk === null || app ? null : md0;
      if (h || md || app) {
        const t = h ? h[1] + ' ' + h[2].trim() : line;
        if (md && !h && cur && cur.md === 1 && !cur.lines.length) { cur.title += ' ' + t; cur.md = 2; heads++; return; }   // заголовок в две строки
        if (!(md && !h && cur && cur.md === 2 && !cur.lines.length)) {
          // подраздел «3.1 …» помнит свой раздел «3 Настройка»
          // ненумерованный подзаголовок («Дроссель и Auto/Manual») лежит в последнем нумерованном разделе
          let parent = '';
          if (h) { const n = h[1]; nums.set(n, t); lastNum = t; if (/\d\.\d/.test(n)) parent = nums.get(n.slice(0, n.lastIndexOf('.'))) || ''; else if (h.romT && h.romT !== t) parent = h.romT; }
          else if (app) lastNum = t;
          else parent = lastNum;
          open(t, '', i + 1, parent); cur.md = h || app ? 0 : 1; cur.app = app ? 1 : 0; heads++; return;
        }
        // третья крупная строка подряд — уже не заголовок, а текст
      }
      // «ПРИЛОЖЕНИЕ К2 / (обязательное) / Коды ошибок» (ГОСТ 2.105): пометка и название — часть заголовка приложения
      if (cur && cur.app && !cur.lines.length) {
        if (/^\((?:обязательное|рекомендуемое|справочное|информационное)\)$/iu.test(l.trim())) { cur.title += ' ' + l.trim(); return; }
        cur.app = 0;
        if (x.o !== 2 && l.length <= 80 && /^[А-ЯЁA-Z]/u.test(l) && !/[.:;,]$/.test(l) && !/^(?:Таблица|Рисунок|Рис\.)\s/u.test(l)) { cur.title += ' ' + l.trim(); return; }
      }
      // «[…]» — подзаголовок только в распознанном тексте; в тексте PDF это значение по умолчанию («[нормальное]») или размер
      const s = x.o === 2 ? null : (l[0] === '【' || x.o ? SUB.exec(l) : null) || (x.o ? SUB_OCR.exec(l) : null);
      if (s) { if (!cur) open('', s[1].trim(), i + 1); else if (cur.lines.length) open(cur.title, s[1].trim(), i + 1, cur.parent); else cur.sub = s[1].trim(); }   // 【Не включается】 сразу под заголовком
      if (!cur) open('', '', i + 1);
      cur.lines.push({ p: i + 1, l: line, o: x.o });
    }));
    if (cur && cur.lines.length) parts.push(cur);
    else if (cur && cur.title && cur.p) parts.push({ ...cur, last: pages.length });
    const src = heads || pages.length < 2 ? parts
      : pages.map((ls, i) => ({ title: 'Страница ' + (i + 1), sub: '', parent: '', lines: ls.map(x => ({ p: i + 1, l: x.l, o: x.o })) })).filter(c => c.lines.length);
    const res = [];
    for (const c of src) {
      if (!c.lines.length) { const pg = []; for (let q = c.p; q <= Math.max(c.p, c.last); q++) pg.push(q); res.push({ title: c.title, sub: c.sub, parent: c.parent || '', pages: pg, text: '', ocr: false }); continue; }
      const total = c.lines.reduce((a, x) => a + x.l.length + 1, 0);
      let buf = [], size = 0;
      const push = () => { if (buf.length) res.push({ title: c.title, sub: c.sub, parent: c.parent || '', pages: [...new Set(buf.map(x => x.p))], text: joinLines(buf.map(x => x.l)), ocr: buf.some(x => x.o) }); buf = []; size = 0; };
      for (const x of c.lines) { buf.push(x); size += x.l.length + 1; if (total > MAX_CHUNK && size >= PART) push(); }
      push();
    }
    return res;
  }

  // Изготовитель из текста документа: «ООО «ЭРИС»», «Общество с ограниченной ответственностью «МИРАКС»». Сначала текст страниц,
  // потом распознанный: на сканах сертификатов бывают и другие организации (испытательные центры).
  const MAKER = /(?:^|[^\p{L}])(?:ООО|ОАО|ЗАО|ПАО|АО|НПП|НПО|НПФ|ФГУП|Общество\s+с\s+ограниченной\s+ответственностью|(?:Закрытое\s+|Открытое\s+|Публичное\s+)?[Аа]кционерное\s+общество)\s*(?:НПП|НПО|НПФ)?\s*[«"“„]\s*([^»"”“\n]{2,40})/u;
  function makerOf(doc) {
    for (const src of [doc.pages || [], doc.ocr || []]) for (const p of src) { const m = MAKER.exec(String(p || '')); if (m) return m[1].trim(); }
    return '';
  }
  // Названия в подписи документа: слова капсом («ЭРИС», «АТОМ», «МИРАКС») или латиницей («Advant»), не короче трёх букв, которых
  // в тексте документа нет со строчной буквы (иначе это обычное слово заголовка: «РУКОВОДСТВО», «Pressure»).
  function namesOf(label, text) {
    const out = new Set();
    for (const m of String(label).matchAll(/\p{L}{3,}/gu)) {
      const w = unify(m[0]), lw = w.toLowerCase().replace(/ё/g, 'е');
      if (!(w === w.toUpperCase() || /^[A-Z][a-z]*$/.test(w)) || out.has(lw)) continue;
      if (new RegExp('(^|[^\\p{L}])' + lw + '(?![\\p{L}])', 'u').test(text)) continue;
      out.add(lw);
    }
    return out;
  }
  // начало первой страницы до первого заголовка, без оглавления и номеров: обычно там производитель и модель
  function headOf(doc) {
    const out = [], first = (doc.pages && doc.pages[0]) || (doc.ocr && doc.ocr[0]) || '';
    for (const x of cleanLines([linesOf(first).map(l => ({ l }))])[0]) {
      const md = MDHEAD.exec(x.l), line = md ? md[1] : x.l;
      if (HEAD.test(line) || (md && out.length)) break;
      out.push(line);
      if (out.join(' ').length >= 160) break;
    }
    return out.join(' ').slice(0, 160);
  }

  /* ---------- словарь синонимов по умолчанию ---------- */
  const SYNONYMS_VERSION = 6;
  const DEFAULT_SYNONYMS = [
    'напряжение = вольтаж = вольт = V',
    'сопротивление = ом = ohm',
    'ток = мА = mA',
    'частота = Гц = Hz = герц',
    'об/мин = rpm = обороты = частота вращения',
    'измерить = замерить = вход',
    'подать = выдать = выход = имитировать',
    'переключить = перевести',
    'датчик давления = ДД',
    'прошивка = firmware',
    'заряжать = зарядка = заряд',
    '# КИПиА: величины и характеристики',
    'давление = pressure',
    'перепад = разность = дифференциальный = differential',
    'расход = flow',
    'уровень = level',
    'температура = temperature',
    'погрешность = точность = accuracy',
    'диапазон = шкала = предел = range = span',
    'ноль = нуль = обнулить = zero',
    'питание = электропитание = supply = power',
    'выход = output',
    'вход = input',
    'вес = весит = масса = weight',
    'корпус = оболочка = housing',
    'срок службы = ресурс',
    'режим = mode',
    '# Действия',
    'подключить = подсоединить = присоединить = подключение = соединение = connect = connection = wiring',
    'схема = diagram',
    'клемма = клеммник = клеммная = терминал = terminal',
    'кабель = провод = проводка = cable = wire',
    'заземление = заземлить = земля = ground = grounding = earth = gnd',
    'монтаж = смонтировать = монтировать = mounting = installation = install',
    'калибровка = калибровать = откалибровать = калибровочный = подстройка = подстроить = подстраивать = calibration = calibrate = trim',
    'выставить = установить = задать = скорректировать = корректировка = подстроить = отрегулировать = регулировка = adjust = trim',
    'изменить = поменять = сменить = перенастроить = перенастройка = change',
    'настройка = настроить = настраивать = конфигурация = setup = settings = configuration',
    'сбросить = сброс = сбрасывать = обнулить = возврат = reset = restore',
    'заводские = заводской = по умолчанию = factory = default',
    'демпфирование = демпфер = усреднение = сглаживание = damping',
    'меню = menu',
    'пароль = password',
    'кнопка = клавиша = button',
    'выбрать = выбор = выберите = выбирать = select',
    'замена = заменить = replace',
    'ремонт = repair',
    'обслуживание = ТО = maintenance',
    'поверка = verification',
    'проверить = проверка = check',
    'продувка = продуть = продувать = purge',
    'очистка = чистка = очистить = почистить = cleaning',
    'эталон = эталонный = reference',
    'манометр = gauge',
    '# Неисправности и признаки',
    'неисправность = отказ = поломка = дефект = fault = failure = malfunction = troubleshooting',
    'ошибка = error = err',
    'авария = аварийный = alarm',
    'обрыв = оборван = разрыв = break',
    'кз = короткое замыкание',
    'плавают = скачут = скачет = скакали = прыгают = колеблются = колебания = нестабильный = нестабильность = дрейф = unstable = drift = fluctuation',
    'показания = показывать = reading = readings',
    'странные = аномальные = некорректные = неправильные = неверные = abnormal',
    'сместился = смещение = уплыл = уплывает = сдвиг = offset = shift',
    'мигает = моргает = мерцает = мигание = blink = blinking = flashing',
    'светодиод = led',
    'индикатор = дисплей = экран = табло = display = lcd',
    'экран = экранирование = экранированный = shield = shielded',
    'замерзание = замерзает = обмерзание = freezing',
    'завис = зависает = зависание = застыл = stuck = freeze',
    'вода = влага = конденсат = moisture = water',
    'окисление = окислились = окисел = коррозия = corrosion',
    'наводки = помехи = шум = noise = interference',
    'утечка = течь = протечка = негерметичность = leak',
    'уплотнение = прокладка = сальник = gasket = seal',
    '# Приборы и сокращения',
    'датчик = преобразователь = трансмиттер = transmitter = sensor = сенсор',
    'термосопротивление = термопреобразователь = rtd = ТС',
    'термопара = термоэлектрический = thermocouple',
    'частотник = частотный = ПЧ = ЧП = vfd = inverter = инвертор',
    'ПЛК = контроллер = plc = controller',
    'ЗИП = запчасти = запасные части = spare parts',
    'импульсная линия = импульсная трубка = отборная линия = impulse line',
    'вентильный блок = клапанный блок = manifold',
    'клапан = вентиль = valve',
    'мембрана = диафрагма = membrane = diaphragm',
    'аккумулятор = батарея = АКБ = battery',
    'коммуникатор = communicator',
    'HART = харт',
    'Modbus = модбас',
    '# Ситуации на объекте (версия 4)',
    'резервуар = емкость = бак = танк = tank = vessel',
    'двигается = движется = перемещается = перемещение = движение = moves',
    'ложное эхо = ложные эхо = карта помех = false echo',
    'мертвая зона = ближняя зона = dead zone',
    'остановлен = остановленный = остановка = остановился = stopped',
    'засор = засорение = засорилась = забилась = забита = закупорка = clogged',
    'замерз = замерзла = перемерзла = обмерзла = ледяная пробка = frozen',
    'обратная связь = feedback',
    'автонастройка = автокалибровка = автоматическая калибровка = autotune',
    'автоколебания = раскачивается = раскачка = колебания клапана = hunting',
    'позиционер = positioner',
    'воздух КИП = сжатый воздух = instrument air',
    'изоляция = мегаомметр = мегер = insulation',
    'NAMUR = намур = NE 43',
    'НСХ = градуировка',
    'холодный спай = свободные концы = cold junction = CJC',
    'компенсационный провод = термокомпенсационный провод = удлинительный провод = extension wire',
    'искрозащита = искробезопасный = искробезопасная цепь = барьер = intrinsic safety',
    'взрывозащита = взрывозащищенный = explosion proof',
    'ПГС = поверочная газовая смесь = span gas',
    'газоанализатор = сигнализатор загазованности = gas detector',
    'отсечка = cutoff',
    'реверс = обратный поток = reverse flow',
    'прямой участок = прямые участки = straight run',
    'пустая труба = незаполненная труба = empty pipe',
    'расходомер = flowmeter = flow meter',
    'уровнемер = level meter',
    'термосопротивление = ТСП = ТСМ',
    'градус = цельсий = celsius = °C',
    'зашкаливает = зашкал = выше верхнего предела = overrange',
    'резистор = нагрузочное сопротивление = resistor',
    '# Газоанализаторы (версия 5)',
    'калибровка = корректировка = корректировать = откорректировать',
    'исправность = исправен = работоспособность = работоспособен',
    'ПНГ = поверочный нулевой газ = нулевой газ = zero gas',
    'СЗО = светозвуковой оповещатель',
    'НКПР = LEL = нижний концентрационный предел распространения пламени',
    'ФИД = фотоионизационный = фотоионизационный детектор',
    '# версия 6 (12.12): Библиотека ТОиР — позиционеры, коммуникаторы, расходомеры, RU = EN для английских руководств',
    'переполюсовка = обратная полярность = перепутал полярность = перепутал плюс и минус = wrong polarity',
    'маленький = малый = небольшой = small',
    'редуктор = фильтр-регулятор = регулятор давления воздуха = air filter regulator',
    'угол = angle',
    'рычаг = lever',
    'крышка = cover',
    'затянуть = затягивать = затяжка = tighten',
    'вытащить = извлечь = вынуть = выдвинуть = remove',
    'запитать = подать питание = подавать питание = power up',
    'не видит = нет связи = не отвечает = no communication',
    'прогонка = автошаг = линейное изменение = ramp',
    'корнеизвлечение = квадратный корень = квадратному корню = square root',
    'перепадник = датчик перепада = разность давлений = differential pressure',
    'защита от записи = блокировка настроек = write protection = write protect',
    'перемычка = джампер = jumper',
    'уравнительный клапан = уравнительный вентиль = equalizing valve',
    'ток отказа = уровень аварийного сигнала = режим отказа = failure mode',
    'насыщение = saturation',
    'время отклика = быстродействие = response time',
    'полевой коммуникатор = HART-коммуникатор = field communicator',
    'обратный поток = двунаправленный = в обоих направлениях = bidirectional',
    'незаполненная труба = неполная труба = труба не полная',
    'вихревой = вихревик = vortex',
    'сумматор = накопленный объем = totalizer',
    'налипание = отложения = нарост = buildup',
    'ложное срабатывание = false trip',
    'задержка = delay',
    'петля = контур = loop',
    'имитация = имитировать = моделирование = симуляция = simulation',
    'ход = ход штока = stroke = travel',
    'привод = актуатор = исполнительный механизм = actuator',
    'ручной = ручное = manual',
    'инициализация = init',
    'адрес опроса = polling address',
    'разбивка диапазона = split range',
    'датчик положения = position transmitter',
    'кабельный ввод = гермоввод = cable gland',
    'шток = stem',
    'концевик = концевой выключатель = limit switch',
    'дергается = гуляет = рыскает = рыскание = работает нестабильно',
    'сдвинулся = съехал = сместился'
  ].join('\n');

  const NO_TEXT = '<i>Текста нет: на странице рисунки или схемы — откройте страницу.</i>';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function close(A, B, d) { for (const x of A) for (const y of B) if (Math.abs(x - y) <= d) return true; return false; }

  /* ---------- прибор по подписи документа ---------- */
  // Как прибор называют на объекте: «фишер», «розмаунт», «трекс», «флюк», «тс600». Слово вопроса сравнивается с подписью
  // документа не буквами, а «скелетом»: кириллица переводится в латиницу, похожие звуки сводятся к одному (x = кс, w = в,
  // c = к, z = с, h не пишется), гласные после первой буквы выбрасываются. «фишер» и «Fisher» — fsr, «розмаунт» и
  // «Rosemount» — rsmnt, «трекс» и «Trex» — trks, «флюк» и «Fluke» — flk, «вибротек» и «ВИБРОТЭК» — vbrtk.
  const TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', ä: 'a', ö: 'o', ü: 'u', é: 'e' };
  const translit = w => [...w.toLowerCase()].map(c => (TRANSLIT[c] !== undefined ? TRANSLIT[c] : c)).join('');
  function skel(w) {
    const t = translit(w).replace(/ph/g, 'f').replace(/x/g, 'ks').replace(/w/g, 'v').replace(/[qc]/g, 'k').replace(/z/g, 's').replace(/h/g, '');
    return (t[0] || '') + t.slice(1).replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
  }
  // номер модели: «TS600», «ASD-5000», «3051SF», «3144Р», «тс600» → ts600, asd5000, 3051sf, 3144r
  const MODEL = /(?<![\p{L}\d])(\p{L}{0,4})[-\s]?(\d{3,5})(\p{L}{0,4})(?![\p{L}\d])/gu;
  const modelsOf = text => { const out = []; for (const m of String(text || '').matchAll(MODEL)) out.push(translit(m[1] + m[2] + m[3])); return out; };

  /* ---------- движок ---------- */
  class Engine {
    constructor() { this.docs = new Map(); this.dirty = true; this.setSynonyms(DEFAULT_SYNONYMS); }
    // документ со сдвинутой кириллицей чинится здесь: и при добавлении, и для библиотек, уже сохранённых битыми (IndexedDB, выгрузки)
    addDoc(doc) { this.docs.set(doc.id, fixShiftedCyr(doc)); this.dirty = true; }
    removeDoc(id) { this.docs.delete(id); this.dirty = true; }
    setSynonyms(text) {
      // строка — группа равнозначных слов или фраз через «=»; строки без «=» (например, «# раздел») пропускаются
      this.syn = []; const words = new Set(), keys = new Set();
      for (const line of String(text || '').split(/\r?\n/)) {
        if (!line.includes('=')) continue;
        const members = line.split('=').map(m => tokenize(m).map(x => x.t)).filter(m => m.length);
        if (members.length < 2) continue;
        const singles = [], phrases = [], keyset = [];
        for (const m of members) {
          for (const w of m) if (/^\p{L}{4,}$/u.test(w)) words.add(w);
          if (m.length === 1) { const f = family(m[0]); singles.push(f); keyset.push(f); continue; }
          phrases.push(m.map(family));
          const lw = m.reduce((a, b) => (b.length > a.length ? b : a));      // фраза ищется по самому длинному слову
          if (lw.length >= 4) keyset.push(family(lw));
        }
        singles.forEach(f => keys.add(f));
        this.syn.push({ singles, phrases, keys: [...new Set(keyset)] });
      }
      this.synWords = [...words].sort(); this.synKeys = keys;
    }
    build() {
      this.chunks = []; this.names = new Map();
      for (const d of this.docs.values()) {
        // «подпись» документа: имя + начало первой страницы (там обычно производитель и модель) + изготовитель, если его названия
        // («МИРАКС») ещё нет в подписи, — ищется во всех фрагментах документа
        let label = d.name + (d.kind === 'pdf' || d.kind === 'image' ? ' ' + headOf(d) : '');
        const text = (d.pages || []).concat(d.ocr || []).join('\n'), maker = makerOf(d);
        if (maker) { const have = new Set(tokenize(label).map(x => x.t)); if ([...namesOf(maker, text)].some(w => !have.has(w))) label += ' ' + maker; }
        for (const w of namesOf(label, text)) { let s = this.names.get(w); if (!s) this.names.set(w, (s = new Set())); s.add(d.id); }
        for (const c of chunkDocument(d)) {
          c.docId = d.id; c.docName = d.name; c.label = label; c.kind = d.kind;
          c.types = sectionTypes([c.parent, c.title, c.sub].join(' '), c.ocr);
          if (d.kind === 'note') c.types.push('fault');                 // заметка с объекта — обычно про неисправность и её устранение
          this.chunks.push(c);
        }
      }
      const post = new Map(), sum = [0, 0], freq = new Map(), ocrFreq = new Map(), lower = new Set(), lowCnt = new Map(), allCnt = new Map();
      this.lowCnt = lowCnt; this.allCnt = allCnt;
      this.lens = [[], []];
      this.chunks.forEach((c, ci) => {
        c.toks = [];
        // поле 0 — подпись документа, затем раздел и подраздел (по ним «совпало в заголовке»); у заметки заголовок — её название
        c.labelLen = c.kind === 'note' ? 0 : tokenize(c.label).length;
        [[c.label, c.parent, c.title, c.sub, c.text ? '' : 'рисунок схема'].join(' '), c.text].forEach((txt, f) => {
          const toks = tokenize(txt); c.toks[f] = toks; this.lens[f][ci] = toks.length; sum[f] += toks.length;
          toks.forEach((tk, pos) => {
            const terms = [tk.t], st = stem(tk.t), at = [];
            if (st !== tk.t && !STOP.has(tk.t)) terms.push(st);   // у служебных слов основа не нужна: «проводят» не должно находиться по «провод»
            // краткое прилагательное — ещё и основой полной формы: «исправен» находится по «исправность», «неисправен» — по «неисправность»
            if (tk.t.length >= 6 && /[бвгджзклмнпрстфхцчшщ]ен$/.test(tk.t)) terms.push(tk.t.slice(0, -2) + 'н');
            if (isNum(tk.t)) {
              const prev = toks[pos - 1], frac = prev && isNum(prev.t) && /^[.,]$/.test(txt.slice(prev.e, tk.s));
              if (/^0\d/.test(tk.t) && !frac) terms.push(tk.t.replace(/^0+(?=\d)/, ''));          // 05 = 5, но дробная часть «0,05» не трогается
              if (frac) { terms.push(prev.t + '.' + tk.t); at.push([prev.t + '.' + tk.t, pos - 1]); }   // «3,6» = «3.6»
              if (minusAt(txt, tk)) terms.push('минус');
            }
            if (f === 1 && tk.t.length >= 4 && /^\p{L}+$/u.test(tk.t)) { const F = c.ocr ? ocrFreq : freq; F.set(tk.t, (F.get(tk.t) || 0) + 1); }
            if (f === 1 && c.kind !== 'note' && txt[tk.s] !== txt[tk.s].toUpperCase()) { lower.add(tk.t); lowCnt.set(tk.t, (lowCnt.get(tk.t) || 0) + 1); }   // слово со строчной в тексте документа
            if (f === 1 && c.kind !== 'note') allCnt.set(tk.t, (allCnt.get(tk.t) || 0) + 1);
            for (const term of terms) { let a = post.get(term); if (!a) post.set(term, (a = [])); a.push(ci, f, pos); }
            for (const [term, p] of at) post.get(term).push(ci, f, p);
          });
        });
      });
      this.avg = sum.map(s => s / Math.max(1, this.chunks.length));
      // слова, которые встречаются только в распознанном тексте: среди них ищутся похожие на слова вопроса
      // слово, чья семья встречается в распознанном тексте трижды и чаще («входной», «входного», «входные»), — настоящее слово,
      // а не ошибка распознавания: похожим на слово вопроса («выходной») оно не считается
      const fam = new Map(); for (const [w, n] of ocrFreq) { const f = family(w); fam.set(f, (fam.get(f) || 0) + n); }
      this.ocrFreq = ocrFreq;
      this.ocrWords = [...ocrFreq.keys()].filter(w => !freq.has(w) && (fam.get(family(w)) || 0) < 3 && !this.synKeys.has(family(w))).sort();
      // для исправления опечаток в вопросе годятся и слова распознанного текста, встреченные не меньше двух раз (ошибки распознавания
      // редко повторяются одинаково) — иначе в библиотеке из одних сканов опечатки не исправлялись бы
      for (const [w, n] of ocrFreq) if (n >= 2 && !freq.has(w)) freq.set(w, n);
      this.post = post; this.terms = [...post.keys()].sort(); this.freq = freq; this.words = [...freq.keys()].sort();
      // название — не обычное слово: в тексте документов библиотеки нигде не встречается со строчной («ПРЕОБРАЗОВАТЕЛЬ» на титуле
      // одного паспорта — не название, если в другом документе есть «преобразователь») и не стоит в словаре синонимов
      for (const w of [...this.names.keys()]) if (lower.has(w) || this.synKeys.has(family(w))) this.names.delete(w);
      this.nameTerms = [...this.names.keys()].sort();
      this.buildDevices();
      this.dirty = false;
    }
    // Приметы прибора у каждого документа: слова подписи (имя файла, начало первой страницы, изготовитель) и частые марки из текста
    // с первых трёх страниц («Fluke», «Trex», «Annubar» — латиницей с заглавной, не меньше 5 раз в документе). Название — не обычное
    // слово: есть не больше чем у 40 % документов (или у трёх сверх тех, у кого оно в подписи), в тексте почти всегда с заглавной
    // (со строчной — не больше 20 %; «HART» есть почти у всех, «руководство» пишут со строчной). Номера моделей — из подписи
    // и частые (от 3 раз) с первых трёх страниц, если они есть не больше чем у трёх документов.
    buildDevices() {
      const docTok = new Map(), docModels = new Map();
      for (const c of this.chunks) {
        let t = docTok.get(c.docId); if (!t) docTok.set(c.docId, (t = new Map()));
        for (const tk of c.toks[1]) t.set(tk.t, (t.get(tk.t) || 0) + 1);
        let m = docModels.get(c.docId); if (!m) docModels.set(c.docId, (m = new Map()));
        for (const x of modelsOf(c.text)) m.set(x, (m.get(x) || 0) + 1);
      }
      const df = new Map(), mdf = new Map();
      for (const t of docTok.values()) for (const w of t.keys()) df.set(w, (df.get(w) || 0) + 1);
      for (const m of docModels.values()) for (const [x, n] of m) if (n >= 3) mdf.set(x, (mdf.get(x) || 0) + 1);
      this.docFreq = df;
      const labelOf = new Map(); for (const c of this.chunks) if (!labelOf.has(c.docId)) labelOf.set(c.docId, c.label);
      const inLabel = new Map(), raw = [];
      for (const [id, label] of labelOf) {
        const words = new Set(tokenize(label).map(x => x.t).filter(w => w.length >= 3 && /^\p{L}+$/u.test(w) && !STOP.has(w) && !EN_STOP.has(w)));
        const t = docTok.get(id) || new Map();
        // марки из текста
        // марки и номера из текста — только те, что есть на первых трёх страницах (титул, введение): там называют прибор
        const d0 = this.docs.get(id), txt = (d0.pages || []).join('\n'), head = (d0.pages || []).slice(0, 3).concat((d0.ocr || []).slice(0, 3)).join('\n'), caps = new Map();
        const headCaps = new Set([...head.matchAll(/(?<![\p{L}])[A-Z][a-zäöü]{3,}|(?<![\p{L}])[A-Z]{3,}(?![\p{L}])/gu)].map(m => m[0].toLowerCase()));
        for (const m of txt.matchAll(/(?<![\p{L}])[A-Z][a-zäöü]{3,}|(?<![\p{L}])[A-Z]{3,}(?![\p{L}])/gu)) { const w = m[0].toLowerCase(); if (headCaps.has(w)) caps.set(w, (caps.get(w) || 0) + 1); }
        for (const [w, n] of caps) if (n >= 5) words.add(w);
        const models = new Set(modelsOf(label)), headModels = new Set(modelsOf(head));
        for (const [x, n] of docModels.get(id) || []) if (n >= 3 && headModels.has(x) && (mdf.get(x) || 0) <= 3) models.add(x);
        raw.push({ id, words, models });
        for (const w of words) inLabel.set(w, (inLabel.get(w) || 0) + 1);
      }
      const N = labelOf.size;
      this.dev = raw.map(({ id, words, models }) => {
        const keys = new Map();
        for (const w of words) {
          const lab = inLabel.get(w) || 0;
          // обычное слово подписи («давления», «руководство», «петли»): есть у многих документов или в тексте чаще пишется со строчной
          if (lab > N / 3 || (df.get(w) || 0) > Math.max(lab + 3, N * 0.4) || this.synKeys.has(family(w)) || (this.lowCnt.get(w) || 0) > 0.2 * (this.allCnt.get(w) || 0)) continue;
          const k = skel(w); if (k.length < 3) continue;
          if (!keys.has(k)) keys.set(k, new Set()); keys.get(k).add(w);
        }
        return { id, keys, models };
      });
    }
    // слово или номер вопроса — примета прибора: документы и сила совпадения (3 — номер модели целиком, 2 — название,
    // 1 — номер, с которого начинается номер модели: «3051» для 3051SF и 3051SHP)
    devicesOf(word, q) {
      const out = new Map(), put = (id, v) => { if (!(out.get(id) >= v)) out.set(id, v); };
      if (!this.dev) return out;
      // обычное слово вопроса («клапан») не название: в текстах оно со строчной или есть у многих документов
      const all = this.allCnt.get(word) || 0, common = (this.lowCnt.get(word) || 0) > 0.2 * all || (this.docFreq.get(word) || 0) > this.docs.size * 0.4;
      if (/^\p{L}{3,}$/u.test(word) && !common) {
        const k = skel(word);
        if (k.length >= 3) for (const d of this.dev) if (d.keys.has(k)) put(d.id, 2);
      }
      return out;
    }
    modelDevices(q) {
      const out = new Map(), put = (id, v) => { if (!(out.get(id) >= v)) out.set(id, v); };
      if (!this.dev) return out;
      for (const m of modelsOf(q)) for (const d of this.dev) for (const x of d.models) {
        if (x === m) put(d.id, 3);
        else if (x.startsWith(m) && /^\d+$/.test(m) && /^\p{L}/u.test(x.slice(m.length))) put(d.id, 1);
      }
      return out;
    }
    stats() { if (this.dirty) this.build(); return { docs: this.docs.size, chunks: this.chunks.length, terms: this.terms.length }; }
    chunksOf(id) { if (this.dirty) this.build(); return this.chunks.filter(c => c.docId === id).length; }
    lookup(alt) {
      const res = new Map();
      const add = a => { for (let i = 0; i < a.length; i += 3) { let e = res.get(a[i]); if (!e) res.set(a[i], (e = [new Set(), new Set()])); e[a[i + 1]].add(a[i + 2]); } };
      if (alt.length <= 2 || isNum(alt) || /^\d+\.\d+$/.test(alt) || PREP.has(alt)) { const a = this.post.get(alt); if (a) add(a); return res; }   // короткие слова, числа и предлоги — только целиком
      for (let i = lowerBound(this.terms, alt); i < this.terms.length && this.terms[i].startsWith(alt); i++) if (this.terms[i] === alt || !STOP.has(this.terms[i])) add(this.post.get(this.terms[i]));
      return res;
    }
    has(alt) {
      const t = this.terms[lowerBound(this.terms, alt)];
      return t !== undefined && (alt.length <= 2 || isNum(alt) ? t === alt : t.startsWith(alt));
    }
    known(word) { const f = family(word); return this.has(f) || this.synKeys.has(f); }
    fixLayout(q, fixes) {
      // слово набрано не в той раскладке: «rjhhtrnbhjdrf» → «корректировка»; меняется, только если исходного нигде нет, а исправленное есть
      return q.replace(/[A-Za-z[\];',.`]{3,}|[А-Яа-яЁё]{3,}/g, run => {
        const lat = /[A-Za-z]/.test(run), from = lat ? EN_KEYS : RU_KEYS, to = lat ? RU_KEYS : EN_KEYS;
        const conv = [...run.toLowerCase()].map(c => { const i = from.indexOf(c); return i >= 0 ? to[i] : c; }).join('');
        const words = s => tokenize(s).map(x => x.t).filter(t => t.length >= 3);
        const a = words(run), b = words(conv);
        if (!b.length || a.some(t => this.known(t)) || !b.every(t => this.known(t))) return run;
        fixes.push({ from: run, to: conv, kind: 'раскладка' });
        return conv;
      });
    }
    fuzzy(word) {
      // опечатка: ближайшее слово из библиотеки или словаря, до 1 правки в коротких словах и до 2 — в длинных
      if (word.length < 5 || !/^\p{L}+$/u.test(word)) return null;
      const max = word.length >= 8 ? 2 : 1;
      let best = null, bd = max + 1, bf = -1;
      for (const list of [this.words, this.synWords]) {
        for (let i = lowerBound(list, word[0]); i < list.length && list[i][0] === word[0]; i++) {
          const w = list[i]; if (w === word || Math.abs(w.length - word.length) > max) continue;
          const d = dist(word, w, max); if (d > max) continue;
          // обычное слово не исправляется в слово другого корня («задвижка» → «задержка», «подогнать» → «подождать»,
          // «лишний» → «линий»): две правки — только в длинном слове с тем же началом; одна правка в коротком слове —
          // только пропущенная буква («клапн» → «клапан») или переставленные соседние буквы
          if (d === 2 && (word.length < 9 || w.slice(0, 5) !== word.slice(0, 5))) continue;
          if (d === 1 && word.length < 7 && !(w.length > word.length || (w.length === word.length && swapped(word, w)))) continue;
          const f = this.freq.get(w) || 0;
          if (d < bd || (d === bd && f > bf)) { best = w; bd = d; bf = f; }
        }
      }
      return best;
    }
    ocrNear(key, alts) {
      // слова распознанного текста, похожие на основу запроса: ошибка распознавания в одной букве (в длинных словах — в двух),
      // в любом месте слова: «сопротивл» ~ «сопротнвление», «калибр» ~ «калнбровка». Распознавание путает буквы, а не переставляет
      // их, поэтому перестановка не считается («потер» ≠ «потре…»); пропуск буквы — только в длинных словах,
      // в коротких (до 7 букв) — только замена похожей по начертанию буквой.
      const max = key.length >= 8 ? 2 : 1, out = [], lens = key.length >= 8 ? [key.length - 1, key.length, key.length + 1] : [key.length, key.length + 1];
      for (const w of this.ocrWords) {
        if (w.length < key.length - max || alts.some(a => w.startsWith(a))) continue;
        let best = max + 1;
        for (const L of lens) if (L >= 4 && L <= w.length) best = Math.min(best, ocrDist(key, w.slice(0, L), max, key.length < 8));
        if (best <= max) { out.push(w); if (out.length >= 12) break; }
      }
      return out;
    }
    groups(q, info = { fixes: [], intents: [] }) {
      if (this.dirty) this.build();
      q = this.fixLayout(String(q || ''), info.fixes);
      const toks = tokenize(q), raw = toks.map(x => x.t), fam = raw.map(family);
      const letters = toks.filter(x => /\p{L}/u.test(x.t)), caps = letters.length >= 2 && letters.every(x => x.up);   // вопрос целиком капсом
      info.intents = detectIntents(toks, q, caps);
      const used = new Array(toks.length).fill(false), gs = [];
      // 1) фразы из словаря («короткое замыкание», «импульсная линия») — одна группа
      for (const set of this.syn) for (const m of set.phrases) for (let i = 0; i + m.length <= fam.length; i++) {
        let ok = true;
        for (let j = 0; j < m.length; j++) if (used[i + j] || fam[i + j] !== m[j]) { ok = false; break; }
        if (!ok || !set.keys.length) continue;
        const lw = raw.slice(i, i + m.length).reduce((a, b) => (b.length > a.length ? b : a));
        gs.push({ word: raw.slice(i, i + m.length).join(' '), alts: set.keys.slice(), own: new Set([family(lw)]) });
        for (let j = 0; j < m.length; j++) used[i + j] = true;
      }
      // 2) слова, числа, единицы
      toks.forEach((tk, i) => {
        if (used[i]) return;
        const t = tk.t, prev = toks[i - 1];
        if (prev && isNum(prev.t) && UNITS.has(t) && /^[\s°]*$/.test(q.slice(prev.e, tk.s))) {
          gs.push({ word: t, alts: UNITS.get(t).slice(), unit: t.length === 1 ? 'strict' : 'any' }); return;
        }
        if (isNum(t)) {
          const frac = prev && isNum(prev.t) && /^[.,]$/.test(q.slice(prev.e, tk.s)), last = gs[gs.length - 1];
          if (frac && last && last.num && last.word === prev.t) { last.word = prev.t + ',' + t; last.alts = [prev.t + '.' + t]; return; }   // «3,6» — одно число
          if (minusAt(q, tk)) gs.push({ word: 'минус', alts: ['минус'] });
          const alts = [t];
          if (!frac && /^0\d/.test(t)) alts.push(t.replace(/^0+(?=\d)/, ''));
          gs.push({ word: t, alts, num: true }); return;
        }
        const stop = STOP.has(t) || EN_STOP.has(t), abbr = tk.up && !caps;     // «ТО», «КЗ», «ПЧ» — аббревиатуры, а не служебные слова
        if (stop && !abbr) return;
        // «без X»: X — то, чего в ответе быть не должно («без калибратора», «без снятия крышки»): совпадение с X не главное,
        // а раздел с X в заголовке ниже
        const prevWord = toks.slice(0, i).reverse().find(x => !/^\d+$/.test(x.t));
        const g = { word: t, key: fam[i], alts: stop ? [] : [PREP.has(t) ? t : fam[i]], stopKey: stop, weak: isInfinitive(t), neg: !!prevWord && prevWord.t === 'без' && toks[i - 1] === prevWord };
        const h = !stop && homo(t); if (h) g.alts.push(h);
        g.own = new Set(g.alts);                                        // своё слово весит больше, чем синоним
        gs.push(g);
      });
      // 2а) название прибора, как на объекте («фишер», «розмаунт», «трекс»): ищется и написанием из подписи («fisher»),
      // как опечатка не исправляется
      for (const g of gs) if (g.key && !g.stopKey && !g.num) {
        const dev = this.devicesOf(g.word);
        if (dev.size && dev.size < this.docs.size) {
          g.dev = dev; const k = skel(g.word);
          for (const d of this.dev) if (dev.has(d.id)) for (const w of d.keys.get(k) || []) if (!g.alts.includes(w)) g.alts.push(w);
          g.own = new Set(g.alts);
        }
      }
      // 3) опечатки: слова нет ни в библиотеке, ни в словаре — берём ближайшее
      for (const g of gs) if (g.key && !g.stopKey && !g.dev && !g.alts.some(a => this.has(a)) && !this.synKeys.has(g.key)) {
        const fix = this.fuzzy(g.word);
        if (fix) { info.fixes.push({ from: g.word, to: fix, kind: 'опечатка' }); g.word = fix; g.key = family(fix); g.alts = [g.key]; g.own = new Set(g.alts); }
      }
      // 4) синонимы
      for (const g of gs) if (g.key) for (const set of this.syn) if (set.singles.includes(g.key)) for (const a of set.keys) if (!g.alts.includes(a)) g.alts.push(a);
      for (const g of gs) if (g.stopKey) g.alts = g.alts.filter(a => a !== g.key);
      // 5) распознанный текст: похожие слова с ошибками распознавания
      if (this.ocrWords.length) for (const g of gs) if (g.key && !g.stopKey && g.key.length >= 5 && /^\p{L}+$/u.test(g.key)) {
        const near = this.ocrNear(g.key, g.alts); if (near.length) g.fz = near;
      }
      // 6) вопрос про неисправность поднимает разделы о неисправностях
      if (raw.some(t => FAULT.has(t))) gs.push({ word: 'неисправность', alts: FAULT_ALTS.slice(), pseudo: true });
      const seen = new Set();
      return gs.filter(g => { if (!g.alts.length) return false; const k = g.alts.slice().sort().join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
    }
    search(q, limit = 10) {
      const t0 = Date.now();
      if (this.dirty) this.build();
      const info = { fixes: [], intents: [] };
      const gs = this.groups(q, info), N = this.chunks.length, k1 = 1.2, b = 0.75, WF = [2, 1];
      const want = new Set(info.intents.map(x => x.id)), how = /(^|[^\p{L}])(как|how)(?![\p{L}])/iu.test(q);
      // понятия: группы с общими вариантами («ток» и «мА», «напряжение» и «В») — одно понятие, совпадение считается один раз
      // («сброс нуля» — два понятия: у «сброса» и «нуля» общий синоним «обнулить», но ни одно слово не синоним другого)
      const par = gs.map((_, i) => i), root = i => (par[i] === i ? i : (par[i] = root(par[i])));
      const own = g => g.own || new Set(g.alts), same = (a, b) => [...own(a)].some(x => b.alts.includes(x));
      for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++)
        if (!gs[i].pseudo && !gs[j].pseudo && (same(gs[i], gs[j]) || same(gs[j], gs[i]))) par[root(j)] = root(i);
      // названный прибор: слово вопроса — название из подписи части документов библиотеки («эрис», «миракс»), но не всех;
      // само слово вопроса, а не его синоним
      const nameDocs = gs.map(g => {
        if (g.num && this.dev) {     // номер модели из вопроса («5300», «644», «3051») — тоже примета прибора
          const ids = new Set(); for (const d of this.dev) for (const x of d.models) if (x === g.word || (x.startsWith(g.word) && /^\p{L}/u.test(x.slice(g.word.length)))) ids.add(d.id);
          return ids.size && ids.size < this.docs.size ? ids : null;
        }
        if (g.pseudo || g.num || g.unit || g.stopKey || !g.key) return null;
        const ids = new Set();
        for (const a of g.own || g.alts) if (a.length >= 3) for (let i = lowerBound(this.nameTerms, a); i < this.nameTerms.length && this.nameTerms[i].startsWith(a); i++) this.names.get(this.nameTerms[i]).forEach(id => ids.add(id));
        if (g.dev) for (const id of g.dev.keys()) ids.add(id);
        return ids.size && ids.size < this.docs.size ? ids : null;
      });
      // сила, с которой вопрос называет прибор документа: 3 — номер модели целиком («asd5000», «3051sf», «тс600»), 2 — название,
      // 1 — номер, с которого начинается номер модели («3051» для 3051SF)
      const devStr = this.modelDevices(q);
      if (devStr.size >= this.docs.size) devStr.clear();
      gs.forEach((g, i) => { if (nameDocs[i]) for (const id of nameDocs[i]) { const v = g.dev && g.dev.get(id) || 2; if (!(devStr.get(id) >= v)) devStr.set(id, v); } });
      const concepts = new Map();   // корень → { weak, pseudo, name }
      gs.forEach((g, i) => {
        const r = root(i), c = concepts.get(r);
        if (!c) concepts.set(r, { weak: !!g.weak, pseudo: !!g.pseudo, name: !!nameDocs[i], neg: !!g.neg }); else { c.weak = c.weak && !!g.weak; c.name = c.name && !!nameDocs[i]; c.neg = c.neg && !!g.neg; }
      });
      const hit = new Map(), score = new Map(), near = new Map(), hits = [], withBez = new Set();
      gs.forEach((g, gi) => {
        const m = new Map();   // фрагмент → [все 0, все 1, своё 0, своё 1, похожее 0, похожее 1]
        const put = (a, kind) => {
          for (const [ci, e] of this.lookup(a)) {
            let x = m.get(ci); if (!x) m.set(ci, (x = [new Set(), new Set(), new Set(), new Set(), new Set(), new Set()]));
            for (let f = 0; f < 2; f++) e[f].forEach(p => { if (kind === 'fz') x[f + 4].add(p); else { x[f].add(p); if (kind === 'own') x[f + 2].add(p); } });
          }
        };
        for (const a of g.alts) put(a, !g.own || g.own.has(a) ? 'own' : 'syn');
        if (g.fz) for (const a of g.fz) put(a, 'fz');
        if (g.unit === 'strict') for (const [ci, x] of m) {          // «В», «А», «с» засчитываются только сразу после числа
          const tk = this.chunks[ci].toks;
          for (let f = 0; f < 2; f++) for (const p of [...x[f]]) if (!(p > 0 && isNum(tk[f][p - 1].t))) { x[f].delete(p); x[f + 2].delete(p); }
          if (!x[0].size && !x[1].size) m.delete(ci);
        }
        hits.push(m);
        if (!m.size) return;
        const idf = Math.log(1 + (N - m.size + 0.5) / (m.size + 0.5)), r = root(gi), rare = !!g.num && m.size <= Math.max(3, N * 0.02);
        for (const [ci, x] of m) {
          const c = this.chunks[ci], exact = x[0].size + x[1].size > 0;
          const inTitle = [...x[0], ...x[4]].some(p => p >= c.labelLen) || (c.kind === 'note' && x[0].size + x[4].size > 0);
          // только похожее слово распознанного текста — 0,6; редкое число вопроса («22 мА», «109 Ом», «PT-101») — 1,5:
          // кто назвал число, ищет именно его, а частые числа («4-20», «24 В») так не выделяются
          const w = (exact ? 1 : 0.6) * (rare ? 1.5 : 1);
          let h = hit.get(ci); if (!h) hit.set(ci, (h = new Map()));
          // «без X» в вопросе и «без X» в тексте — совпадение, а не исключение
          const bez = g.neg && [0, 1].some(f => [...x[f]].some(p => p > 0 && c.toks[f][p - 1] && c.toks[f][p - 1].t === 'без'));
          if (bez) withBez.add(r + ':' + ci);
          const o = h.get(r); if (!o || w > o.w) h.set(r, { w, title: inTitle || (o && o.title) }); else if (inTitle) o.title = true;
          if (concepts.get(r).name) continue;     // название прибора в тексте его же документа — не слово ответа
          let s = 0;
          for (let f = 0; f < 2; f++) {
            const fz = [...x[f + 4]].filter(p => !x[f].has(p)).length;
            const tf = x[f + 2].size + 0.7 * (x[f].size - x[f + 2].size) + 0.6 * fz;   // по синониму — 0,7 от своего слова
            if (tf) s += WF[f] * idf * tf * (k1 + 1) / (tf + k1 * (1 - b + b * this.lens[f][ci] / (this.avg[f] || 1)));
          }
          score.set(ci, (score.get(ci) || 0) + s);
        }
      });
      const posOf = x => [new Set([...x[0], ...x[4]]), new Set([...x[1], ...x[5]])];
      for (let i = 0; i + 1 < hits.length; i++) for (const [ci, a] of hits[i]) {
        const c = hits[i + 1].get(ci); if (!c) continue;
        const A = posOf(a), C = posOf(c);
        if (close(A[0], C[0], 3) || close(A[1], C[1], 3)) near.set(ci, (near.get(ci) || 0) + 1);
      }
      const sumOf = (ci, pick) => { let s = 0; for (const [r, o] of hit.get(ci) || []) { let k = concepts.get(r); if (k.neg && withBez.has(r + ':' + ci)) k = { ...k, neg: false }; s += pick(k, o); } return s; };
      const main = ci => sumOf(ci, (k, o) => (k.pseudo || k.weak || k.neg ? 0 : o.w));   // предметные понятия вопроса
      const cover = ci => sumOf(ci, (k, o) => (k.name ? 0 : k.pseudo ? 0.5 * o.w : o.w));   // все, кроме названия прибора; признак неисправности — полслова
      const words = ci => sumOf(ci, k => (k.pseudo ? 0 : 1));
      const inTitle = ci => sumOf(ci, (k, o) => (!k.pseudo && !k.name && o.title ? (k.neg ? -1 : 1) : 0));
      // раздел подходит к типу вопроса; вопрос без явного типа и без «как» («напряжение питания», «масса») — скорее про характеристики
      const fit = ci => { const t = this.chunks[ci].types; return want.size ? (t.some(x => want.has(x)) ? 2 : 0) : (!how && t.includes('spec') ? 1 : 0); };
      const note = ci => (this.chunks[ci].kind === 'note' ? 1 : 0);   // своя запись с объекта выше документа при равном совпадении
      // фрагмент документа названного прибора, где совпало и что-то кроме названия, — выше фрагментов других приборов
      const named = ci => (devStr.has(this.chunks[ci].docId) && sumOf(ci, (k, o) => (k.pseudo || k.weak || k.name ? 0 : o.w)) > 0 ? devStr.get(this.chunks[ci].docId) : 0);
      const K = [...hit.keys()].map(ci => ({ ci, named: named(ci), main: main(ci), fit: fit(ci), title: inTitle(ci), note: note(ci), cover: cover(ci), near: near.get(ci) || 0, score: score.get(ci) }));
      K.sort((x, y) => y.named - x.named || y.main - x.main || y.fit - x.fit || y.title - x.title || y.note - x.note || y.cover - x.cover || y.near - x.near || y.score - x.score);
      // первая тройка — из разных разделов: вторая часть того же раздела (длинный раздел режется на части) уступает место
      // следующему разделу и встаёт сразу за тройкой
      { const secKey = ci => { const c = this.chunks[ci]; return c.docId + '|' + c.parent + '|' + c.title + '|' + c.sub; };
        const top = [], later = [], seen = new Set();
        for (const k of K) { const key = secKey(k.ci); if (top.length < 3 && seen.has(key)) later.push(k); else { if (top.length < 3) seen.add(key); top.push(k); } }
        if (later.length) { const head = top.slice(0, 3); K.length = 0; K.push(...head, ...later, ...top.slice(3)); } }
      const of = [...concepts.values()].filter(k => !k.pseudo).length;
      // вес группы вопроса в отрывке: понятие считается один раз; признак неисправности, глагол-инфинитив и название прибора — меньше
      // редкое слово весит больше частого («угол» больше, чем «обратная связь», которая есть в каждом разделе монтажа)
      const idfs = hits.map(m => Math.log(1 + (N - m.size + 0.5) / (m.size + 0.5))), idfMax = Math.max(1e-9, ...idfs);
      const gw = gs.map((g, i) => { const k = concepts.get(root(i)); return { r: root(i), w: (k.pseudo ? 0.3 : k.name ? 0.2 : k.weak ? 0.6 : 1) * (0.6 + 0.4 * idfs[i] / idfMax) }; });
      const results = K.slice(0, limit).map(k => {
        const ci = k.ci, marks = new Set(); hits.forEach(m => { const x = m.get(ci); if (x) { x[1].forEach(p => marks.add(p)); x[5].forEach(p => marks.add(p)); } });
        return { chunk: this.chunks[ci], cover: words(ci), of, named: k.named, fit: k.fit, title: k.title, near: k.near, score: k.score, marks, ...this.passage(this.chunks[ci], marks, hits, ci, gw) };
      });
      return { groups: gs, intents: info.intents, fixes: info.fixes, total: K.length, results, ms: Date.now() - t0 };
    }
    // Отрывок: окно текста фрагмента, где больше всего разных понятий вопроса (своё слово весит больше синонима), — не начало
    // раздела. Окно начинается с начала предложения или пункта, а если начало абзаца (новая строка после точки, пункт списка,
    // шаг «1.», «①») совсем рядом выше — с него. Ответ: snippet — HTML с подсветкой; passage — тот же текст без разметки;
    // page — страница PDF, где начинается отрывок (у фрагмента на нескольких страницах).
    passage(c, marks, hits, ci, gw, width = 36) {
      const toks = c.toks[1], text = c.text || '';
      if (!toks.length) return { snippet: text ? esc(text.slice(0, 200)) : NO_TEXT, passage: text.slice(0, 200), page: (c.pages || [])[0] };
      const at = new Map();          // позиция → понятие → вес
      hits.forEach((m, gi) => {
        const x = m.get(ci); if (!x) return; const { r, w } = gw[gi];
        const put = (p, v) => { let e = at.get(p); if (!e) at.set(p, (e = new Map())); if (!(e.get(r) >= v)) e.set(r, v); };
        x[1].forEach(p => put(p, (x[3].has(p) ? 1 : 0.8) * w)); x[5].forEach(p => put(p, 0.6 * w));
      });
      // начала предложений и абзацев
      const sent = [0], para = new Set([0]);
      for (let p = 1; p < toks.length; p++) {
        const gap = text.slice(toks[p - 1].e, toks[p].s), ch = text[toks[p].s], prev = text.slice(Math.max(0, toks[p - 1].s - 1), toks[p - 1].e);
        const cap = ch !== ch.toLowerCase() || /\d/.test(ch), bullet = /[•●▪■◦·①-⑳➀-➉*]|(^|\n)\s*[-–—]\s*$/.test(gap);
        const num = isNum(toks[p - 1].t) && /^\.?\s+$/.test(gap) && /(^|\n)\s*$/.test(text.slice(Math.max(0, toks[p - 1].s - 1), toks[p - 1].s));   // «1. Подайте», «3) …»
        if (gap.includes('\n') && (/[.!?:;]\s*\n/.test(gap) || bullet || (cap && /[^\p{L},(-]\s*\n/u.test(gap) === false && cap))) { sent.push(p); para.add(p); }
        else if (bullet && cap) { sent.push(p); para.add(p); }
        else if (/[.!?]\s+$/.test(gap) && cap && !(isNum(toks[p - 1].t) && isNum(toks[p].t))) sent.push(p);
        if (num && cap) para.add(p - 1);
      }
      for (const p of para) if (!sent.includes(p)) sent.push(p);
      sent.sort((a, b) => a - b);
      const pos = [...at.keys()].sort((a, b) => a - b);
      const scoreOf = (s0, e0) => { const best = new Map(); let n = 0; for (const p of pos) { if (p < s0) continue; if (p >= e0) break; n++; for (const [r, v] of at.get(p)) if (!(best.get(r) >= v)) best.set(r, v); } let sc = 0; for (const v of best.values()) sc += v; return sc * 100 + Math.min(n, 10); };
      let best = 0, bestSc = -1;
      for (const s0 of sent) { const sc = scoreOf(s0, s0 + width); if (sc > bestSc) { bestSc = sc; best = s0; } }
      // самое позднее начало предложения с тем же набором понятий (отрывок начинается там, где начинается ответ)
      for (const s0 of sent) if (s0 > best && pos.some(p => p >= s0 && p < s0 + width)) { if (scoreOf(s0, s0 + width) >= bestSc - Math.min(10, 0) && Math.floor(scoreOf(s0, s0 + width) / 100) >= Math.floor(bestSc / 100)) best = s0; else break; }
      // начало абзаца рядом выше
      let start = best; for (let p = best; p >= Math.max(0, best - 18); p--) if (para.has(p)) { start = p; break; }
      const end = Math.min(toks.length, best + width), from = toks[start].s, to = toks[end - 1].e;
      const plainText = text.slice(from, to).replace(/\s*\n\s*/g, ' ');
      return {
        snippet: (start > 0 ? '… ' : '') + this.markup(c, marks, from, to).replace(/\n/g, ' ') + (end < toks.length ? ' …' : ''),
        passage: plainText, page: this.pageOf(c, text.slice(from, to))
      };
    }
    // страница, где начинается отрывок: первые слова отрывка ищутся в тексте страниц фрагмента
    pageOf(c, part) {
      const pg = c.pages || []; if (pg.length < 2) return pg[0];
      const d = this.docs.get(c.docId); if (!d) return pg[0];
      const key = tokenize(part).slice(0, 6).map(x => x.t).join(' ');
      for (const p of pg) { const t = tokenize(String((d.pages || [])[p - 1] || '') + '\n' + String((d.ocr || [])[p - 1] || '')).map(x => x.t).join(' '); if (key && t.includes(key)) return p; }
      return pg[0];
    }
    markup(c, marks, from = 0, to = c.text.length) {
      if (!c.text) return NO_TEXT;
      const toks = c.toks[1]; let html = '', cur = from;
      toks.forEach((tk, p) => { if (marks.has(p) && tk.s >= from && tk.e <= to) { html += esc(c.text.slice(cur, tk.s)) + '<mark>' + esc(c.text.slice(tk.s, tk.e)) + '</mark>'; cur = tk.e; } });
      return html + esc(c.text.slice(cur, to));
    }
  }

  return { stem, family, tokenize, unify, cleanOcr, shiftedCyr, unshiftCyr: unshift, chunkDocument, Engine, DEFAULT_SYNONYMS, SYNONYMS_VERSION, esc };
});
