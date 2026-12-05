/* ТОиР-справочник · офлайн-поиск по документам и заметкам.
   Работает без интернета и без зависимостей:
   - русский стеммер (Snowball) + «семейная» основа: калибровка / калибровать → «калибр», показывает / показания → «показ»;
     лёгкий английский стеммер: calibration / calibrating → «calibr»;
   - документ режется на фрагменты по заголовкам («4.5 …», «## …», 【…】), иначе по страницам; колонтитулы и оглавление убираются;
   - индекс хранит и слово, и основу; запрос ищется по началу основы, числа — точно (Pt100 ≠ Pt1000, 05 = 5);
   - коды и обозначения: «Е05» кириллицей = «E05» латиницей; единица при числе не теряется («24 В»);
   - опечатки («калибравка») и неверная раскладка («rjhhtrnbhjdrf») исправляются, если исправленное слово есть в библиотеке или словаре;
   - синонимы — общий словарь движка: строка «вольтаж = напряжение = V», можно фразы: «кз = короткое замыкание»;
   - тип вопроса → тип раздела: «какое напряжение» → характеристики, «как выставить ноль» → настройка, «почему не…» → неисправности;
   - порядок выдачи: сколько предметных слов вопроса совпало → подходит ли раздел к типу вопроса → своя заметка выше документа →
     сколько совпало всего, с глаголами («выставить», «поменять») → стоят ли слова рядом → BM25 (заголовок ×2).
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
    'делать делает сделал сделали проводить проводят проводится провести выполнять выполнить выполняют производить произвести осуществлять'));
  const EN_STOP = new Set(W('the a an of to in on at by for from with and or is are be how what why when where which do does can i my it this that'));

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
  const TOK = /\p{L}+|\p{N}+/gu;
  function tokenize(text) {
    const out = []; let m; TOK.lastIndex = 0;
    while ((m = TOK.exec(text))) {
      const w = m[0];
      out.push({ t: w.toLowerCase().replace(/ё/g, 'е'), s: m.index, e: m.index + w.length, up: w.length >= 2 && w === w.toUpperCase() && w !== w.toLowerCase() });
    }
    return out;
  }
  const isNum = t => /^\d+$/.test(t);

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
  function lowerBound(list, x) { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] < x) lo = m + 1; else hi = m; } return lo; }

  /* ---------- тип вопроса и тип раздела ---------- */
  const INTENTS = [
    ['spec', 'характеристики', 'какой какая какое какие каким каких какую каков какова каково каковы сколько максимальн минимальн допустим номинальн характеристик specification'],
    ['wiring', 'подключение и монтаж', 'подключ подсоедин присоедин схем клемм распиновк распайк провод кабел заземл монтаж смонтир wiring wire connect terminal ground install mount'],
    ['setup', 'настройка и калибровка', 'настро настраив калибр откалибр выстав задат задать измен помен перенастр сброс сбрас обнул возврат меню пароль ноль нол нул диапазон шкал демпф корректир подстр zero trim calibr reset restore setup config rerange damping menu password'],
    ['codes', 'коды ошибок', 'код кода коды ошибк означа значит расшифр error err alarm'],
    ['fault', 'неисправности', 'не нет почему неисправ поломк отказ авари сбой сбоя обрыв замыкан кз утечк течь перегрев плава скач нестабильн дрейф завис мига пропада врет troubleshoot fault problem unstable stuck'],
    ['service', 'обслуживание и поверка', 'обслуживан периодичн часто чистк очист продув поверк межповерочн maintenance clean'],
    ['safety', 'безопасность', 'безопасн опасн safety']
  ].map(([id, name, cues]) => ({ id, name, cues: W(cues) }));
  const SECTIONS = [
    ['spec', /характеристик|технические данные|технических данных|основные параметры|основные данные|specification|technical data/],
    ['wiring', /подключени|подключать|соединени|монтаж|схема|клемм|электрическ|wiring|connection|installation|mounting|terminal/],
    ['setup', /настройк|калибровк|корректировк|подстройк|конфигур|меню|программирован|диапазон|демпф|нул[яьюе]|сброс|заводск|возврат|паролем|пароль|поверк|zero|trim|range|calibrat|setup|configur|menu|damping|reset|password/],
    ['codes', /код[аы]? ошиб|коды|ошибк|сообщени|error|alarm/],
    ['fault', /неисправн|отказ|ремонт|устранени|troubleshoot|fault|задаваемые вопросы|faq|проблем/],
    ['service', /обслуживан|поверк|периодичн|maintenance|cleaning/],
    ['safety', /безопасн|safety|warning|предупрежд/]
  ];
  const sectionTypes = title => { const t = title.toLowerCase().replace(/ё/g, 'е'); return SECTIONS.filter(([, re]) => re.test(t)).map(([id]) => id); };
  const CODE = /(^|[^\p{L}\d])\p{L}{1,4}[-\s]?\d{1,3}(?![\p{L}\d])/u;
  function detectIntents(toks, q, caps) {
    const found = new Set(), content = toks.filter(x => !STOP.has(x.t) && !EN_STOP.has(x.t));
    for (const tk of toks) {
      const t = tk.t, stop = STOP.has(t) || EN_STOP.has(t);
      if (t === 'то') { if (tk.up && !caps) found.add('service'); continue; }   // «ТО» — техническое обслуживание
      for (const it of INTENTS) if (it.cues.some(c => (stop ? t === c : t.startsWith(c)))) found.add(it.id);
    }
    if (CODE.test(q) && content.length <= 2) found.add('codes');                // вопрос — один код: «Е05», «E-07»
    return INTENTS.filter(it => found.has(it.id)).map(it => ({ id: it.id, name: it.name }));
  }

  /* ---------- документ → фрагменты ---------- */
  const HEAD = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+([A-ZА-ЯЁ][^.!?:;,]{1,70})$/u;
  const MDHEAD = /^#{1,6}\s+(.{2,120})$/u;              // «## Заголовок»: так помечены строки крупным шрифтом из PDF и заголовки в TXT/MD
  const SUB = /^[【\[]\s*([^】\]]*[А-Яа-яЁё][^】\]]*)[】\]]/u;
  const MAX_CHUNK = 1400, PART = 900;

  function cleanPages(pages) {
    const pl = pages.map(p => String(p || '').split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean));
    const key = l => l.replace(/\d+/g, '#'), cnt = new Map();
    if (pl.length >= 3) for (const ls of pl) for (const k of new Set(ls.map(key))) cnt.set(k, (cnt.get(k) || 0) + 1);
    const thr = Math.max(3, Math.ceil(pl.length * 0.5));
    return pl.map(ls => ls.filter(l =>
      !/^[\d\s\-–—/]{1,9}$/.test(l) &&                                         // номер страницы
      !/(\.\s?){5,}|…{2,}|_{5,}/.test(l) &&                                      // строка оглавления
      !(pl.length >= 3 && l.length < 120 && (cnt.get(key(l)) || 0) >= thr)));    // колонтитул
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
  function chunkDocument(doc) {
    const pages = cleanPages(doc.pages || []);
    const parts = []; let cur = null, heads = 0;
    // раздел, под которым до следующей страницы нет текста (только рисунки или схемы), остаётся отдельным фрагментом без текста
    const open = (title, sub, p) => {
      if (cur && cur.lines.length) parts.push(cur);
      else if (cur && cur.title && cur.p && p > cur.p) parts.push({ ...cur, last: p - 1 });
      cur = { title, sub, lines: [], p };
    };
    pages.forEach((ls, i) => {
      for (const l of ls) {
        const md = MDHEAD.exec(l), line = md ? md[1].trim() : l;
        const h = HEAD.exec(line);
        if (h || md) {
          const t = h ? h[1] + ' ' + h[2].trim() : line;
          if (md && !h && cur && cur.md === 1 && !cur.lines.length) { cur.title += ' ' + t; cur.md = 2; heads++; continue; }   // заголовок в две строки
          if (!(md && !h && cur && cur.md === 2 && !cur.lines.length)) { open(t, '', i + 1); cur.md = h ? 0 : 1; heads++; continue; }
          // третья крупная строка подряд — уже не заголовок, а текст
        }
        const s = SUB.exec(l);
        if (s) { if (!cur) open('', s[1].trim(), i + 1); else if (cur.lines.length) open(cur.title, s[1].trim(), i + 1); else cur.sub = s[1].trim(); }   // 【Не включается】 сразу под заголовком
        if (!cur) open('', '', i + 1);
        cur.lines.push({ p: i + 1, l: line });
      }
    });
    if (cur && cur.lines.length) parts.push(cur);
    else if (cur && cur.title && cur.p) parts.push({ ...cur, last: pages.length });
    const src = heads || pages.length < 2 ? parts
      : pages.map((ls, i) => ({ title: 'Страница ' + (i + 1), sub: '', lines: ls.map(l => ({ p: i + 1, l })) })).filter(c => c.lines.length);
    const res = [];
    for (const c of src) {
      if (!c.lines.length) { const pg = []; for (let q = c.p; q <= Math.max(c.p, c.last); q++) pg.push(q); res.push({ title: c.title, sub: c.sub, pages: pg, text: '' }); continue; }
      const total = c.lines.reduce((a, x) => a + x.l.length + 1, 0);
      let buf = [], size = 0;
      const push = () => { if (buf.length) res.push({ title: c.title, sub: c.sub, pages: [...new Set(buf.map(x => x.p))], text: joinLines(buf.map(x => x.l)) }); buf = []; size = 0; };
      for (const x of c.lines) { buf.push(x); size += x.l.length + 1; if (total > MAX_CHUNK && size >= PART) push(); }
      push();
    }
    return res;
  }

  // начало первой страницы до первого заголовка, без оглавления и номеров: обычно там производитель и модель
  function headOf(pages) {
    const out = [];
    for (const l of cleanPages([(pages || [])[0] || ''])[0]) {
      const md = MDHEAD.exec(l), line = md ? md[1] : l;
      if (HEAD.test(line) || (md && out.length)) break;
      out.push(line);
      if (out.join(' ').length >= 160) break;
    }
    return out.join(' ').slice(0, 160);
  }

  /* ---------- словарь синонимов по умолчанию ---------- */
  const SYNONYMS_VERSION = 3;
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
    'Modbus = модбас'
  ].join('\n');

  const NO_TEXT = '<i>Текста нет: на странице рисунки или схемы — откройте страницу.</i>';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function close(A, B, d) { for (const x of A) for (const y of B) if (Math.abs(x - y) <= d) return true; return false; }

  /* ---------- движок ---------- */
  class Engine {
    constructor() { this.docs = new Map(); this.dirty = true; this.setSynonyms(DEFAULT_SYNONYMS); }
    addDoc(doc) { this.docs.set(doc.id, doc); this.dirty = true; }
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
      this.chunks = [];
      for (const d of this.docs.values()) {
        // «подпись» документа: имя + начало первой страницы (там обычно производитель и модель) — ищется во всех его фрагментах
        const label = d.name + (d.kind === 'pdf' ? ' ' + headOf(d.pages) : '');
        for (const c of chunkDocument(d)) {
          c.docId = d.id; c.docName = d.name; c.label = label; c.kind = d.kind; c.types = sectionTypes([c.title, c.sub].join(' '));
          if (d.kind === 'note') c.types.push('fault');                 // заметка с объекта — обычно про неисправность и её устранение
          this.chunks.push(c);
        }
      }
      const post = new Map(), sum = [0, 0], freq = new Map();
      this.lens = [[], []];
      this.chunks.forEach((c, ci) => {
        c.toks = [];
        [[c.label, c.title, c.sub, c.text ? '' : 'рисунок схема'].join(' '), c.text].forEach((txt, f) => {
          const toks = tokenize(txt); c.toks[f] = toks; this.lens[f][ci] = toks.length; sum[f] += toks.length;
          toks.forEach((tk, pos) => {
            const terms = [tk.t], st = stem(tk.t);
            if (st !== tk.t) terms.push(st);
            if (/^0\d/.test(tk.t)) {                                    // 05 = 5, но дробная часть «0,05» не трогается
              const prev = toks[pos - 1];
              if (!(prev && isNum(prev.t) && /^[.,]$/.test(txt.slice(prev.e, tk.s)))) terms.push(tk.t.replace(/^0+(?=\d)/, ''));
            }
            if (f === 1 && tk.t.length >= 4 && /^\p{L}+$/u.test(tk.t)) freq.set(tk.t, (freq.get(tk.t) || 0) + 1);
            for (const term of terms) { let a = post.get(term); if (!a) post.set(term, (a = [])); a.push(ci, f, pos); }
          });
        });
      });
      this.avg = sum.map(s => s / Math.max(1, this.chunks.length));
      this.post = post; this.terms = [...post.keys()].sort(); this.freq = freq; this.words = [...freq.keys()].sort(); this.dirty = false;
    }
    stats() { if (this.dirty) this.build(); return { docs: this.docs.size, chunks: this.chunks.length, terms: this.terms.length }; }
    chunksOf(id) { if (this.dirty) this.build(); return this.chunks.filter(c => c.docId === id).length; }
    lookup(alt) {
      const res = new Map();
      const add = a => { for (let i = 0; i < a.length; i += 3) { let e = res.get(a[i]); if (!e) res.set(a[i], (e = [new Set(), new Set()])); e[a[i + 1]].add(a[i + 2]); } };
      if (alt.length <= 2 || isNum(alt)) { const a = this.post.get(alt); if (a) add(a); return res; }   // короткие слова и числа — только целиком
      for (let i = lowerBound(this.terms, alt); i < this.terms.length && this.terms[i].startsWith(alt); i++) add(this.post.get(this.terms[i]));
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
          const f = this.freq.get(w) || 0;
          if (d < bd || (d === bd && f > bf)) { best = w; bd = d; bf = f; }
        }
      }
      return best;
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
          const alts = [t], frac = prev && isNum(prev.t) && /^[.,]$/.test(q.slice(prev.e, tk.s));
          if (!frac && /^0\d/.test(t)) alts.push(t.replace(/^0+(?=\d)/, ''));
          gs.push({ word: t, alts, num: true }); return;
        }
        const stop = STOP.has(t) || EN_STOP.has(t), abbr = tk.up && !caps;     // «ТО», «КЗ», «ПЧ» — аббревиатуры, а не служебные слова
        if (stop && !abbr) return;
        const g = { word: t, key: fam[i], alts: stop ? [] : [fam[i]], stopKey: stop, weak: isInfinitive(t) };
        const h = !stop && homo(t); if (h) g.alts.push(h);
        g.own = new Set(g.alts);                                        // своё слово весит больше, чем синоним
        gs.push(g);
      });
      // 3) опечатки: слова нет ни в библиотеке, ни в словаре — берём ближайшее
      for (const g of gs) if (g.key && !g.stopKey && !g.alts.some(a => this.has(a)) && !this.synKeys.has(g.key)) {
        const fix = this.fuzzy(g.word);
        if (fix) { info.fixes.push({ from: g.word, to: fix, kind: 'опечатка' }); g.word = fix; g.key = family(fix); g.alts = [g.key]; g.own = new Set(g.alts); }
      }
      // 4) синонимы
      for (const g of gs) if (g.key) for (const set of this.syn) if (set.singles.includes(g.key)) for (const a of set.keys) if (!g.alts.includes(a)) g.alts.push(a);
      for (const g of gs) if (g.stopKey) g.alts = g.alts.filter(a => a !== g.key);
      // 5) вопрос про неисправность поднимает разделы о неисправностях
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
      const cover = new Map(), words = new Map(), main = new Map(), score = new Map(), near = new Map(), hits = [];
      for (const g of gs) {
        const m = new Map();
        for (const a of g.alts) {
          const own = !g.own || g.own.has(a);
          for (const [ci, e] of this.lookup(a)) {
            let x = m.get(ci); if (!x) m.set(ci, (x = [new Set(), new Set(), new Set(), new Set()]));   // поля 0–1: все совпадения, 2–3: по своему слову
            for (let f = 0; f < 2; f++) e[f].forEach(p => { x[f].add(p); if (own) x[f + 2].add(p); });
          }
        }
        if (g.unit === 'strict') for (const [ci, x] of m) {          // «В», «А», «с» засчитываются только сразу после числа
          const tk = this.chunks[ci].toks;
          for (let f = 0; f < 2; f++) for (const p of [...x[f]]) if (!(p > 0 && isNum(tk[f][p - 1].t))) { x[f].delete(p); x[f + 2].delete(p); }
          if (!x[0].size && !x[1].size) m.delete(ci);
        }
        hits.push(m);
        if (!m.size) continue;
        const idf = Math.log(1 + (N - m.size + 0.5) / (m.size + 0.5));
        for (const [ci, x] of m) {
          cover.set(ci, (cover.get(ci) || 0) + (g.pseudo ? 0.5 : 1));   // признак неисправности весит полслова
          if (!g.pseudo) words.set(ci, (words.get(ci) || 0) + 1);
          if (!g.pseudo && !g.weak) main.set(ci, (main.get(ci) || 0) + 1);
          let s = 0;
          for (let f = 0; f < 2; f++) {
            const tf = x[f + 2].size + 0.7 * (x[f].size - x[f + 2].size);   // совпадение по синониму — 0,7 от своего слова
            if (tf) s += WF[f] * idf * tf * (k1 + 1) / (tf + k1 * (1 - b + b * this.lens[f][ci] / (this.avg[f] || 1)));
          }
          score.set(ci, (score.get(ci) || 0) + s);
        }
      }
      for (let i = 0; i + 1 < hits.length; i++) for (const [ci, a] of hits[i]) {
        const c = hits[i + 1].get(ci);
        if (c && (close(a[0], c[0], 3) || close(a[1], c[1], 3))) near.set(ci, (near.get(ci) || 0) + 1);
      }
      // раздел подходит к типу вопроса; вопрос без явного типа и без «как» («напряжение питания», «масса») — скорее про характеристики
      const fit = ci => { const t = this.chunks[ci].types; return want.size ? (t.some(x => want.has(x)) ? 2 : 0) : (!how && t.includes('spec') ? 1 : 0); };
      const note = ci => (this.chunks[ci].kind === 'note' ? 1 : 0);   // своя запись с объекта выше документа при равном совпадении
      const ranked = [...cover.keys()].sort((x, y) => (main.get(y) || 0) - (main.get(x) || 0) || fit(y) - fit(x) || note(y) - note(x) ||
        cover.get(y) - cover.get(x) || (near.get(y) || 0) - (near.get(x) || 0) || score.get(y) - score.get(x));
      const results = ranked.slice(0, limit).map(ci => {
        const marks = new Set(); hits.forEach(m => { const x = m.get(ci); if (x) x[1].forEach(p => marks.add(p)); });
        return { chunk: this.chunks[ci], cover: words.get(ci) || 0, of: gs.filter(g => !g.pseudo).length, fit: fit(ci), near: near.get(ci) || 0, score: score.get(ci), marks, snippet: this.snippet(this.chunks[ci], marks, hits, ci) };
      });
      return { groups: gs, intents: info.intents, fixes: info.fixes, total: ranked.length, results, ms: Date.now() - t0 };
    }
    snippet(c, marks, hits, ci, width = 30) {
      const toks = c.toks[1];
      if (!toks.length) return c.text ? esc(c.text.slice(0, 200)) : NO_TEXT;
      const gAt = new Map();
      hits.forEach((m, gi) => { const x = m.get(ci); if (x) x[1].forEach(p => { if (!gAt.has(p)) gAt.set(p, new Set()); gAt.get(p).add(gi); }); });
      const pos = [...gAt.keys()].sort((a, b) => a - b);
      let best = 0, bestSc = -1;
      for (const p0 of pos.length ? pos : [0]) {
        const s0 = Math.max(0, p0 - 6), e0 = s0 + width, g = new Set(); let n = 0;
        for (const p of pos) if (p >= s0 && p < e0) { gAt.get(p).forEach(x => g.add(x)); n++; }
        if (g.size * 100 + n > bestSc) { bestSc = g.size * 100 + n; best = s0; }
      }
      const e0 = Math.min(toks.length, best + width);
      return (best > 0 ? '… ' : '') + this.markup(c, marks, toks[best].s, toks[e0 - 1].e).replace(/\n/g, ' ') + (e0 < toks.length ? ' …' : '');
    }
    markup(c, marks, from = 0, to = c.text.length) {
      if (!c.text) return NO_TEXT;
      const toks = c.toks[1]; let html = '', cur = from;
      toks.forEach((tk, p) => { if (marks.has(p) && tk.s >= from && tk.e <= to) { html += esc(c.text.slice(cur, tk.s)) + '<mark>' + esc(c.text.slice(tk.s, tk.e)) + '</mark>'; cur = tk.e; } });
      return html + esc(c.text.slice(cur, to));
    }
  }

  return { stem, family, tokenize, chunkDocument, Engine, DEFAULT_SYNONYMS, SYNONYMS_VERSION, esc };
});
