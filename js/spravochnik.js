/* ТОиР-справочник — интерфейс приложения.
   Главный экран: разделы одним уровнем («Давление» → Метран-150, Rosemount 3051 и остальные), вид материалов,
   приборы и материалы. Иконка поиска открывает экран поиска с подсказками; найденное открывается в просмотре,
   страница по нажатию — на весь экран (щипок, два касания, свайп). Данные и поиск — js/biblioteka.js.
   Назад (кнопка телефона, жест, «‹») закрывает верхний экран: каждый экран и шторка — шаг истории браузера.
   Меню в шапке: скачать по ссылке, поиск, A− и A+, 3D-модели, отправить и принять (пакет .toir.json), настройки;
   справа вверху — светлая или тёмная тема, в строке состояния — «Как это работает» (справка, как в Tag list).
   Экраны и шторки открываются и закрываются плавно (класс .out перед hidden).
   Файл: js/spravochnik.js. */
(function () {
  'use strict';
  const B = window.Biblioteka, { esc, tokenize, stem, family, shiftedCyr, unshiftCyr } = window.OfflineSearch;
  const E = B.E, docs = B.docs, M3 = window.Model3D || null;
  const $ = s => document.querySelector(s);
  const NONE = '\u0000';                                         // «Без раздела»
  const ru = (a, b) => String(a).localeCompare(String(b), 'ru', { numeric: true });
  const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const IC = {
    dev: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="3"/><circle cx="12" cy="11" r="4"/><path d="M12 11l2-2M8 18h8"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
    cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M5 4h14v16H5z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
    fault: '<svg viewBox="0 0 24 24"><path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17.2v.3"/></svg>',
    hist: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4l3 2"/></svg>',
    q: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>',
    sec: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M9 11h6M9 15h4"/></svg>',
    fill: '<svg viewBox="0 0 24 24"><path d="M17 17 7 7M7 15V7h8"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
    move: '<svg viewBox="0 0 24 24"><path d="M3 7h7l2 2h9v10H3z"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    del: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
    ocr: '<svg viewBox="0 0 24 24"><path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M8 10h8M8 14h5"/></svg>',
    open: '<svg viewBox="0 0 24 24"><path d="M4 12s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6z"/><circle cx="12" cy="12" r="2.5"/></svg>',
    img: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m20.5 16-5-5-8 8"/></svg>',
    wrench: '<svg viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.1L3.5 17.2a1.8 1.8 0 0 0 2.6 2.6l5.8-5.8a4 4 0 0 0 5.1-5.4l-2.4 2.4-2.3-.5-.5-2.3z"/></svg>',
    folder: '<svg viewBox="0 0 24 24"><path d="M3 7h7l2 2h9v10H3z"/><path d="M12 12v4M10 14h4"/></svg>',
    d3: '<svg viewBox="0 0 24 24"><path d="M12 2.8 4 7.3v9.4l8 4.5 8-4.5V7.3z"/><path d="M4 7.3 12 12l8-4.7M12 12v9.2"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M21.5 2.5 10.8 13.2"/><path d="m21.5 2.5-6.8 19-3.9-8.3-8.3-3.9Z"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M12 3.5v11"/><path d="m7.5 10 4.5 4.5 4.5-4.5"/><path d="M4.5 15.5v1.8A2.7 2.7 0 0 0 7.2 20h9.6a2.7 2.7 0 0 0 2.7-2.7v-1.8"/></svg>',
    inbox: '<svg viewBox="0 0 24 24"><path d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5"/><path d="M5.5 5h13l2 8.5V19H3.5v-5.5z"/><path d="M12 3v7M9.5 7.5 12 10l2.5-2.5"/></svg>',
    cloud: '<svg viewBox="0 0 24 24"><path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 10.3 3.9 3.9 0 0 1 17.4 18"/><path d="M12 11v9M9 17l3 3 3-3"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>'
  };
  const HELP_FLIP = '<span class="flip" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7.3v6.2"/><circle class="d" cx="12" cy="16.9" r="1.15"/></svg><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.4 9.6a2.7 2.7 0 1 1 3.9 2.4c-.8.4-1.3.95-1.3 1.9v.2"/><circle class="d" cx="12" cy="16.9" r="1.15"/></svg></span>';

  /* ---------- разделы: один уровень ---------- */
  const SEC_KEY = 'toir-razdely';
  const DEFAULT_SECTIONS = ['Давление', 'Расход', 'Уровень', 'Температура', 'Клапаны и позиционеры', 'Газоанализаторы', 'Приводы и ПЧ', 'Вибрация', 'Калибраторы и коммуникаторы', 'Общее'];
  let sections = store.get(SEC_KEY, null);
  if (!Array.isArray(sections)) sections = DEFAULT_SECTIONS.slice();
  const saveSections = () => store.set(SEC_KEY, sections);
  function syncSections() { let ch = false; for (const d of docs.values()) if (d.section && !sections.includes(d.section)) { sections.push(d.section); ch = true; } if (ch) saveSections(); }
  // раздел по тексту документа, если при добавлении не выбран: подсказки по словам названия и первых страниц
  const HINTS = [
    ['Давление', /давлени|pressure|манометр|вакуумметр/g], ['Расход', /расход|flow|массомер|annubar|кориолис/g],
    ['Уровень', /уровн|level|радарн|буйков/g], ['Температура', /температур|термопар|термометр|термопреобразовател|temperature|pt100/g],
    ['Клапаны и позиционеры', /позиционер|positioner|клапан|valve|задвижк|регулирующ/g], ['Газоанализаторы', /газоанализ|нкпр|довзрывоопасн|детектор газ|\blel\b/g],
    ['Приводы и ПЧ', /частотн|преобразователь частоты|инвертор|vfd|inverter|электродвигател/g], ['Вибрация', /вибрац|vibration|виброскорост/g],
    ['Калибраторы и коммуникаторы', /калибратор|calibrator|коммуникатор|communicator/g]
  ];
  function guessSection(doc) {
    const text = (doc.name + '\n' + (doc.pages || []).slice(0, 3).join('\n')).toLowerCase().replace(/ё/g, 'е');
    const sc = HINTS.filter(([s]) => sections.includes(s)).map(([s, re]) => [s, (text.match(re) || []).length + 4 * ((doc.name.toLowerCase().match(re) || []).length)]).sort((a, b) => b[1] - a[1]);
    return sc.length && sc[0][1] >= 3 && sc[0][1] >= 1.5 * ((sc[1] || [0, 0])[1]) ? sc[0][0] : '';
  }

  /* ---------- виды материалов ---------- */
  const KINDS = [['all', 'Все'], ['doc', 'Документы'], ['photo', 'Фото'], ['note', 'Заметки'], ['fixed', 'Устранения'], ['open', 'Неисправности']];
  const kindOf = d => d.kind === 'image' ? 'photo' : d.kind === 'note' ? (d.note && d.note.type === 'fault' ? ((d.note.fix || '').trim() ? 'fixed' : 'open') : 'note') : 'doc';
  // значок материала: рисунок вида и формат файла подписью (символы ✎ ✓ есть не во всех шрифтах телефона — только SVG)
  const OK_SVG = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const fmtOf = d => d.kind === 'pdf' ? 'PDF' : d.kind === 'image' ? ((String(d.mime || '').split('/')[1] || 'фото').replace('jpeg', 'jpg').toUpperCase().slice(0, 4)) : d.kind === 'note' ? '' : 'TXT';
  const badge = d => { const k = kindOf(d); return { photo: ['ph', IC.img], note: ['nt', IC.note], fixed: ['fx', IC.wrench], open: ['op', IC.wrench] }[k] || ['', IC.doc]; };
  const badgeHtml = d => { const [cls, ic] = badge(d), f = fmtOf(d); return `<span class="badge ${cls}">${ic}${f ? `<small>${esc(f)}</small>` : ''}</span>`; };
  const day = t => t ? new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  // как ищется файл: по тексту, после распознавания или только по названию — [класс метки, текст]
  function findState(d) {
    const plan = d.ocrPlan || [], all = plan.length, done = plan.filter(j => j.done && !j.error).length, err = plan.filter(j => j.error).length;
    if (all && done < all) return ['warn', `${B.inQueue(d.id) ? 'распознаётся' : 'ждёт распознавания'} · ${done} из ${all}${err ? `, ошибок ${err}` : ''}`];
    if (d.kind === 'image') return done ? ['ok', 'текст распознан · ищется'] : ['acc', 'фото · по названию'];
    const hasText = (d.pages || []).some(t => t && t.trim().length > 20) || (d.ocr || []).some(t => t && t.trim().length > 20);
    return hasText ? ['ok', all ? 'распознано · ищется' : 'ищется по тексту'] : ['warn', 'только по названию'];
  }
  // строка под названием: прибор, страницы или дата, раздел
  function metaOf(d, ctx = {}) {
    const k = kindOf(d), parts = [];
    if (ctx.dev && d.device) parts.push(esc(d.device));
    if (k === 'doc') parts.push(d.kind === 'pdf' ? `${d.pages.length} стр.` : 'текст');
    else if (k === 'photo') parts.push('фото');
    else parts.push(day(d.changed || d.added));
    if (ctx.sec && d.section) parts.push(esc(d.section));
    return parts.join(' · ');
  }
  // метки под строкой: вид записи или как ищется файл, файл на телефоне, без раздела
  function pillsOf(d, ctx = {}) {
    const k = kindOf(d), P = (cls, t) => `<span class="pill ${cls}">${esc(t)}</span>`, out = [];
    if (k === 'note') out.push(P('', 'заметка'));
    else if (k === 'fixed') out.push(P('ok', 'устранено'));
    else if (k === 'open') out.push(P('warn', 'не решена'));
    else out.push(P(...findState(d)));
    if (d.src) out.push(d.missing ? P('err', 'файл не найден на месте') : P('acc', 'на телефоне'));
    if (ctx.sec && !d.section) out.push(P('warn', 'без раздела'));
    return `<span class="pills">${out.join('')}</span>`;
  }
  const devKey = s => String(s || '').trim().toLowerCase().replace(/ё/g, 'е');
  function devices() { const m = new Map(); for (const d of docs.values()) if (d.device) { const k = devKey(d.device); if (!m.has(k)) m.set(k, { name: d.device.trim(), docs: [] }); m.get(k).docs.push(d); } return m; }
  const docsOfDevice = name => [...docs.values()].filter(d => devKey(d.device) === devKey(name));
  // раздел прибора — тот, где лежит больше его материалов; запись о приборе без выбранного раздела ложится туда же
  function sectionOfDevice(name) { const c = new Map(); for (const d of docsOfDevice(name)) if (d.section) c.set(d.section, (c.get(d.section) || 0) + 1); let best = '', n = 0; for (const [s, k] of c) if (k > n) { n = k; best = s; } return best; }

  /* ---------- навигация: экран или шторка — шаг истории, «Назад» закрывает верхний ---------- */
  const stack = [], afterPop = [], hideT = new Map();
  const BG = { sheet: 'sheetBg', help: 'helpBg' };
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // показать: если элемент ещё доигрывает закрытие — отменить его
  function show(id) {
    for (const x of [id, BG[id]]) { if (!x) continue; const el = $('#' + x); clearTimeout(hideT.get(x)); el.classList.remove('out'); el.hidden = false; }
  }
  // спрятать плавно: класс .out (анимация в css/app.css), затем hidden
  function hide(id) {
    for (const x of [id, BG[id]]) {
      if (!x) continue; const el = $('#' + x);
      if (el.hidden) continue;
      if (reduce() || x === 'full') { el.hidden = true; continue; }
      el.classList.add('out'); clearTimeout(hideT.get(x));
      hideT.set(x, setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, 200));
    }
  }
  function push(id, onClose) { show(id); stack.push({ id, onClose }); history.pushState({ depth: stack.length }, ''); lock(); }
  // заменить верхний слой (шторку) экраном без нового шага истории: всё в том же касании, поэтому поле поиска
  // получает фокус сразу и клавиатура на iPhone открывается
  function swap(id, onClose) {
    const t = stack[stack.length - 1];
    if (!t) { push(id, onClose); return; }
    stack.pop(); hide(t.id); if (t.onClose) t.onClose();
    show(id); stack.push({ id, onClose }); lock();
  }
  function back() { if (stack.length) history.back(); }
  function closeThen(fn) { if (!stack.length) { fn(); return; } afterPop.push(fn); history.back(); }
  const top = () => (stack.length ? stack[stack.length - 1].id : '');
  const isOpen = id => stack.some(s => s.id === id);
  function lock() {
    document.body.classList.toggle('lock', stack.length > 0);
    // при открытой шторке сообщение — вверху экрана, чтобы не закрывать её кнопки
    const on = stack.some(t => t.id === 'sheet' || t.id === 'help'), was = document.body.classList.contains('sheet-on');
    document.body.classList.toggle('sheet-on', on);
    if (on && !was) { const t = $('#toast'); if (t) t.hidden = true; }
  }
  window.addEventListener('popstate', e => {
    const depth = (e.state && e.state.depth) || 0;
    while (stack.length > depth) { const t = stack.pop(); hide(t.id); if (t.onClose) t.onClose(); }
    lock();
    const fns = afterPop.splice(0); fns.forEach(fn => fn());
  });
  history.replaceState({ depth: 0 }, '');
  document.querySelectorAll('.screen .back').forEach(b => b.addEventListener('click', back));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && stack.length) { e.preventDefault(); back(); }
    else if (e.key === '/' && !stack.length && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); openSearch(null); }
  });

  /* ---------- сообщения ---------- */
  let toastT = 0;
  function toast(msg, kind, action) {
    const el = $('#toast'); if (!msg) return;
    el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
    el.className = 'toast' + (kind ? ' ' + kind : ''); el.hidden = false;
    if (action) el.querySelector('button').onclick = () => { el.hidden = true; clearTimeout(toastT); action.fn(); };
    el.classList.remove('out');
    clearTimeout(toastT); toastT = setTimeout(() => { el.classList.add('out'); toastT = setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, 200); }, action ? 6500 : kind === 'err' ? 7000 : 3500);
  }
  B.on('status', (m, k) => toast(m, k));
  B.on('ocr', (msg, frac) => {
    $('#ocrBar').hidden = !msg; document.body.classList.toggle('ocr-on', !!msg);
    if (msg) { $('#ocrMsg').textContent = msg; $('#ocrFill').style.width = Math.round(100 * frac) + '%'; }
  });
  $('#ocrStop').addEventListener('click', () => B.stopOcr());

  /* ---------- шторка ---------- */
  // opt.help — ключ страницы справки: кнопка «!/?» слева от крестика
  function openSheet(html, bind, opt = {}) {
    // содержимое — во внутреннем блоке: обработчики вешаются на новые элементы и не копятся на самой шторке
    const sh = $('#sheet'); sh.innerHTML = '<div class="sh-in">' + html + '</div>';
    const inner = sh.firstChild;
    if (top() !== 'sheet') push('sheet');                     // уже открыта — меняется только содержимое
    const h = inner.firstElementChild;
    if (h && h.tagName === 'H3') {
      const head = document.createElement('div'); head.className = 'sh-head'; h.replaceWith(head); head.append(h);
      if (opt.help) head.insertAdjacentHTML('beforeend', `<button type="button" class="sh-help" data-help="${opt.help}" aria-label="Справка">${HELP_FLIP}</button>`);
      head.insertAdjacentHTML('beforeend', `<button type="button" class="ico sh-x" aria-label="Закрыть">${IC.x}</button>`);
      head.lastChild.addEventListener('click', back);
    }
    // поля шторок: без подсказок контактов и автозамены (iPhone предлагает «Автозаполнить контакт» в поле «Название»)
    inner.querySelectorAll('input:not([type=checkbox])').forEach(i => { i.setAttribute('autocomplete', 'off'); i.setAttribute('autocorrect', 'off'); i.setAttribute('spellcheck', 'false'); if (!i.name) i.name = 'toir-' + (i.id || 'f'); });
    inner.querySelectorAll('.foot .primary').forEach(b => { if (!b.querySelector('svg')) b.insertAdjacentHTML('beforeend', OK_SVG); });
    if (bind) bind(inner); sh.scrollTop = 0;
  }
  $('#sheetBg').addEventListener('click', back);
  const act = (key, icon, label, small, cls) => `<button type="button" data-a="${key}"${cls ? ` class="${cls}"` : ''}>${icon}<span class="t">${esc(label)}${small ? `<small>${esc(small)}</small>` : ''}</span></button>`;
  function longPress(el, fn) {
    let t = 0, fired = false;
    el.addEventListener('pointerdown', e => { fired = false; const target = e.target; t = setTimeout(() => { fired = true; fn(target); }, 550); });
    ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach(ev => el.addEventListener(ev, e => { if (ev !== 'pointermove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 6) clearTimeout(t); }));
    el.addEventListener('click', e => { if (fired) { e.stopPropagation(); e.preventDefault(); fired = false; } }, true);
    el.addEventListener('contextmenu', e => { e.preventDefault(); if (!fired) { fired = true; clearTimeout(t); fn(e.target); } });
  }

  /* ---------- главный экран ---------- */
  const ui = { section: store.get('toir-razdel', ''), kind: 'all' };
  if (ui.section !== '' && ui.section !== NONE && !sections.includes(ui.section)) ui.section = '';
  const inSection = (d, s) => (s === '' ? true : s === NONE ? !d.section : d.section === s);
  const realSection = s => (s && s !== NONE ? s : '');
  function renderTabs(all) {
    const cnt = new Map(); let none = 0; for (const d of all) { if (d.section) cnt.set(d.section, (cnt.get(d.section) || 0) + 1); else none++; }
    const tab = (v, label, n) => `<button type="button" class="tab${n ? '' : ' empty'}${v === NONE ? ' none' : ''}" data-s="${esc(v)}" aria-pressed="${ui.section === v}">${esc(label)}${n ? `<span class="n">${n}</span>` : ''}</button>`;
    $('#sections').innerHTML = tab('', 'Все', all.length) + sections.map(s => tab(s, s, cnt.get(s) || 0)).join('') + (none ? tab(NONE, 'Без раздела', none) : '');
    const kc = new Map(); for (const d of all) if (inSection(d, ui.section)) kc.set(kindOf(d), (kc.get(kindOf(d)) || 0) + 1);
    $('#kinds').innerHTML = KINDS.filter(([k]) => k === 'all' || kc.get(k) || ui.kind === k).map(([k, l]) => `<button type="button" class="tab" data-k="${k}" aria-pressed="${ui.kind === k}">${l}${k !== 'all' ? `<span class="n">${kc.get(k) || 0}</span>` : ''}</button>`).join('');
    $('#kinds').hidden = !all.length;
  }
  function entriesHtml(list, ctx = {}) {
    // в разделе: сначала приборы (материалы с одним названием прибора — одна строка), потом материалы без прибора
    const devs = new Map(), single = [];
    for (const d of list) { if (d.device) { const k = devKey(d.device); if (!devs.has(k)) devs.set(k, { name: d.device.trim(), docs: [] }); devs.get(k).docs.push(d); } else single.push(d); }
    const dv = [...devs.values()].sort((a, b) => ru(a.name, b.name)).map(v => {
      const c = new Map(); for (const d of v.docs) c.set(kindOf(d), (c.get(kindOf(d)) || 0) + 1);
      const parts = [['doc', 'док.'], ['photo', 'фото'], ['note', 'зам.'], ['fixed', 'устр.'], ['open', 'неиспр.']].filter(([k]) => c.get(k)).map(([k, l]) => `${c.get(k)} ${l}`);
      const letters = v.name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase();
      return `<button type="button" class="item" data-dev="${esc(v.name)}"><span class="badge dev">${esc(letters)}</span><span class="tx"><b>${esc(v.name)}</b><span class="m">Прибор · ${parts.join(' · ')}</span></span>${IC.chev}</button>`;
    });
    return dv.join('') + single.sort((a, b) => ru(a.name, b.name)).map(d => itemHtml(d, ctx)).join('');
  }
  function itemHtml(d, ctx = {}) {
    return `<div class="item" role="button" tabindex="0" data-id="${esc(d.id)}">${badgeHtml(d)}<span class="tx"><b>${esc(d.name)}</b><span class="m">${metaOf(d, ctx)}</span>${pillsOf(d, ctx)}</span><button type="button" class="more" data-more="${esc(d.id)}" aria-label="Действия: ${esc(d.name)}">${IC.more}</button></div>`;
  }
  function renderHome() {
    const all = [...docs.values()], devs = devices();
    $('#stat').textContent = 'Без сети · ' + (all.length ? `${all.length} ${plural(all.length, 'материал', 'материала', 'материалов')}${devs.size ? ` · ${devs.size} ${plural(devs.size, 'прибор', 'прибора', 'приборов')}` : ''}` : 'библиотека пуста');
    renderTabs(all);
    $('#devNames').innerHTML = [...devs.values()].sort((a, b) => ru(a.name, b.name)).map(v => `<option value="${esc(v.name)}">`).join('');
    const box = $('#homeList');
    if (!all.length) {
      box.innerHTML = `<div class="empty"><b>Справочник пуст</b>Всё хранится и ищется на этом телефоне, без интернета.<ol><li>Добавьте паспорта, руководства, схемы, сканы и фото — можно сразу пачкой, в нужный раздел.</li><li>Записывайте заметки и неисправности с объекта.</li><li>Ищите своими словами: «как выставить ноль», «ошибка Е05», «ток 22 мА» — откроется нужная страница.</li></ol><div class="row"><button class="primary" type="button" data-add>+ Добавить файлы</button></div></div>`;
      return;
    }
    const list = all.filter(d => inSection(d, ui.section) && (ui.kind === 'all' || kindOf(d) === ui.kind));
    if (!list.length) {
      const where = ui.section === '' ? 'в справочнике' : ui.section === NONE ? 'без раздела' : `в разделе «${ui.section}»`;
      box.innerHTML = `<div class="empty"><b>${ui.kind === 'all' ? `Пока пусто ${esc(where)}` : `${esc(KINDS.find(k => k[0] === ui.kind)[1])} ${esc(where)}: нет`}</b>${ui.section && ui.section !== NONE ? 'Добавьте документы, фото или запись — они лягут в этот раздел.' : ''}<div class="row"><button class="primary" type="button" data-add>+ Добавить</button></div></div>`;
      return;
    }
    const head = `<div class="group-h"><span>${esc([ui.section === '' ? 'Все материалы' : ui.section === NONE ? 'Без раздела' : ui.section, ui.kind === 'all' ? '' : KINDS.find(k => k[0] === ui.kind)[1]].filter(Boolean).join(' · '))}</span><span class="mono">${list.length}</span></div>`;
    if (ui.kind !== 'all') {
      box.innerHTML = `${head}<div class="list">${list.sort((a, b) => (b.changed || b.added) - (a.changed || a.added)).map(d => itemHtml(d, { dev: true, sec: ui.section === '' })).join('')}</div>`;
      return;
    }
    if (ui.section !== '') { box.innerHTML = `${head}<div class="list">${entriesHtml(list)}</div>`; return; }
    // «Все»: по разделам
    let html = '';
    for (const s of [...sections, NONE]) {
      const part = list.filter(d => inSection(d, s)); if (!part.length) continue;
      html += `<div class="group-h"><span>${esc(s === NONE ? 'Без раздела' : s)}</span><span class="mono">${part.length}</span></div><div class="list">${entriesHtml(part)}</div>`;
    }
    box.innerHTML = html;
  }
  $('#sections').addEventListener('click', e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    ui.section = b.dataset.s; store.set('toir-razdel', ui.section); renderHome();
    const t = $(`#sections [data-s="${CSS.escape(ui.section)}"]`); if (t) t.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  });
  longPress($('#sections'), t => { const b = t.closest && t.closest('[data-s]'); if (b && b.dataset.s && b.dataset.s !== NONE) sectionSheet(b.dataset.s); });
  $('#kinds').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { ui.kind = b.dataset.k; renderHome(); } });
  $('#addSection').addEventListener('click', () => newSectionSheet(name => { ui.section = name; store.set('toir-razdel', name); renderHome(); }));
  function listClicks(box) {
    box.addEventListener('click', e => {
      if (e.target.closest('[data-add]')) { addMenu(); return; }
      const m = e.target.closest('[data-more]'); if (m) { e.stopPropagation(); materialSheet(m.dataset.more); return; }
      const dv = e.target.closest('[data-dev]'); if (dv) { openDevice(dv.dataset.dev); return; }
      const it = e.target.closest('[data-id]'); if (it) openMaterial(it.dataset.id);
    });
    box.addEventListener('keydown', e => { const it = e.target.closest('.item[data-id]'); if (it && e.target === it && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openMaterial(it.dataset.id); } });
  }
  listClicks($('#homeList')); listClicks($('#devItems'));
  $('#openSearch').addEventListener('click', () => openSearch(null));
  $('#openSettings').addEventListener('click', openSettings);
  $('#fab').addEventListener('click', () => addMenu());
  // A− и A+: масштаб всего экрана — текста, вкладок, кнопок, шторок (90–130 %); страница на весь экран не масштабируется
  const FZ = [0.9, 1, 1.1, 1.2, 1.3];
  let fzi = FZ.indexOf(store.get('toir-masshtab', 1)); if (fzi < 0) fzi = 1;
  function applyZoom(say) {
    document.documentElement.style.setProperty('--fz', FZ[fzi]); store.set('toir-masshtab', FZ[fzi]);
    $('#zoomOut').disabled = fzi === 0; $('#zoomIn').disabled = fzi === FZ.length - 1;
    if (say) toast(`Масштаб ${Math.round(FZ[fzi] * 100)} %`);
  }
  $('#zoomOut').addEventListener('click', () => { if (fzi > 0) { fzi--; applyZoom(true); } });
  $('#zoomIn').addEventListener('click', () => { if (fzi < FZ.length - 1) { fzi++; applyZoom(true); } });
  applyZoom(false);

  /* ---------- прибор ---------- */
  let curDev = null;
  function openDevice(name) { curDev = name; push('devScreen', () => { curDev = null; }); renderDevice(); $('#devScreen').scrollTop = 0; }
  function renderDevice() {
    if (!curDev) return;
    const list = docsOfDevice(curDev);
    if (!list.length) { if (top() === 'devScreen') back(); return; }
    const secs = [...new Set(list.map(d => d.section || 'без раздела'))];
    $('#devName').textContent = list[0].device.trim(); $('#devMeta').textContent = `${secs.join(', ')} · ${list.length} ${plural(list.length, 'материал', 'материала', 'материалов')}`;
    let html = '';
    for (const [k, l] of KINDS.slice(1)) {
      const part = list.filter(d => kindOf(d) === k).sort((a, b) => ru(a.name, b.name)); if (!part.length) continue;
      html += `<div class="group-h"><span>${l}</span><span class="mono">${part.length}</span></div><div class="list">${part.map(d => itemHtml(d)).join('')}</div>`;
    }
    // 3D: документ прибора, вид которого узнан, а если не узнан ни у одного — выбор вида по первому документу
    const ds3 = M3 ? list.filter(d => d.kind !== 'note') : [], a3 = ds3.map(d => M3.analyze(d)).find(a => a && a.ok) || (ds3[0] ? M3.analyze(ds3[0]) : null);
    html += `<div class="row" style="margin-top:16px"><button type="button" class="primary" id="devAdd">+ Добавить к прибору</button>${a3 ? `<button type="button" id="dev3d">${IC.d3}3D-модель</button>` : ''}</div>`;
    $('#devItems').innerHTML = html;
    if (a3) $('#dev3d').onclick = () => open3dFor(a3);
    $('#devAdd').onclick = () => addMenu({ section: list[0].section || '', device: list[0].device.trim() });
  }
  $('#devSearch').addEventListener('click', () => { if (curDev) openSearch({ type: 'device', name: curDev }); });
  $('#devEdit').addEventListener('click', () => { if (curDev) placeSheet({ title: 'Прибор', sub: 'Название и раздел — для всех материалов прибора.', docs: docsOfDevice(curDev), rename: true }); });

  /* ---------- материал: открыть, действия ---------- */
  function openMaterial(id) {
    const d = docs.get(id); if (!d) return;
    if (d.kind === 'note') openNote(id); else openDoc(d, 1);
  }
  function materialSheet(id) {
    const d = docs.get(id); if (!d) return;
    const note = d.kind === 'note', pend = B.hasOcr && B.ocrPending(d) && !B.inQueue(d.id), a3 = !note && M3 ? M3.analyze(d) : null;
    openSheet(`<h3>${esc(d.name)}</h3><p class="sub">${metaOf(d, { dev: true, sec: true })}${pillsOf(d, { sec: true })}</p><div class="acts grid">
      ${act('open', IC.open, 'Открыть', '', 'primary')}${note ? act('edit', IC.edit, 'Изменить') : act('find', IC.q, 'Искать в нём')}
      ${a3 ? (M3.store.byDoc(d.id) ? act('3d', IC.d3, 'Открыть 3D-модель', M3.store.byDoc(d.id).name, 'wide') : a3.ok ? act('3d', IC.d3, 'Создать 3D-принцип', `${a3.kind.toLowerCase()} — по данным документа`, 'wide') : act('3d', IC.d3, 'Создать 3D-принцип', 'вид прибора не узнан — выбрать', 'wide')) : ''}
      ${act('move', IC.move, 'Раздел и прибор', [d.section || 'без раздела', d.device || 'без прибора'].join(' · '), 'wide')}
      ${note ? '' : act('ren', IC.edit, 'Переименовать', '', 'wide')}${pend ? act('ocr', IC.ocr, 'Распознать', 'сканы и картинки, в фоне', 'wide') : ''}
      ${d.src && B.native ? act('relink', IC.doc, 'Указать файл заново', d.missing ? 'файл переместили или переименовали' : d.src.path ? d.src.path + '/' + d.src.name : d.src.name, 'wide') : ''}
      ${act('del', IC.del, d.src ? 'Убрать из справочника' : 'Удалить', d.src ? 'файл на телефоне останется' : '', 'danger wide')}</div>`, sh => {
      sh.querySelector('.acts').addEventListener('click', e => {
        const b = e.target.closest('[data-a]'); if (!b) return;
        const a = b.dataset.a;
        if (a === 'open') closeThen(() => openMaterial(id));
        else if (a === 'edit') closeThen(() => openEditor(d));
        else if (a === 'find') openSearch({ type: 'doc', id, name: d.name }, true);
        else if (a === '3d') open3dFor(a3);
        else if (a === 'move') placeSheet({ title: 'Раздел и прибор', docs: [d] });
        else if (a === 'ren') renameSheet(d);
        else if (a === 'ocr') { B.recognizeDoc(id); back(); toast('Распознаю в фоне — текст будет искаться вместе с остальным.', 'ok'); }
        else if (a === 'relink') closeThen(() => relinkDoc(d));
        else if (a === 'del') {
          if (!b.classList.contains('arm')) { b.classList.add('arm'); b.querySelector('.t').firstChild.textContent = 'Точно удалить?'; return; }
          closeThen(() => removeWithUndo([d]));
        }
      });
    });
  }
  async function relinkDoc(d) {
    const l = await B.native.pickFiles(false); if (!l || !l[0]) return;
    await B.relink(d, l[0]); toast('Файл указан.', 'ok');
    if (view && view.d.id === d.id) drawPage();
  }
  async function removeWithUndo(list) {
    const kept = [];
    for (const d of list) { kept.push([d, await B.fileOf(d.id)]); await B.remove(d.id); }
    toast(list.length === 1 ? `«${list[0].name}» удалён.` : `Удалено: ${list.length}.`, '', { label: 'Вернуть', fn: async () => { for (const [d, buf] of kept) await B.restore(d, buf); toast('Возвращено.', 'ok'); } });
  }
  function renameSheet(d) {
    openSheet(`<h3>Переименовать</h3><p class="sub">Название ищется вместе с текстом документа.</p><input id="shTitle" type="text" enterkeyhint="done" value="${esc(d.name)}" aria-label="Заголовок материала"><div class="foot"><button type="button" data-a="no">Отмена</button><button type="button" class="primary" data-a="ok">Сохранить</button></div>`, sh => {
      // курсор в конец, без выделения всего текста: на iPhone выделение открывает меню и ручки поверх шторки
      const inp = sh.querySelector('#shTitle'); inp.focus(); const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch (e) {}
      const ok = async () => { if (inp.value.trim() && inp.value.trim() !== d.name) { d.name = inp.value.trim(); await B.update(d, true); toast('Название сохранено.', 'ok'); } back(); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
      sh.querySelector('.foot').addEventListener('click', e => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'ok') ok(); else back();
      });
    });
  }

  /* ---------- шторка «Куда положить»: раздел (один уровень) и прибор ---------- */
  function secChips(box, get, set, opts = {}) {
    const draw = () => {
      const v = get();
      box.innerHTML = (opts.auto ? `<button type="button" data-v="" aria-pressed="${v === ''}">Определить по тексту</button>` : `<button type="button" data-v="" aria-pressed="${v === ''}">Без раздела</button>`) +
        sections.map(s => `<button type="button" data-v="${esc(s)}" aria-pressed="${v === s}">${esc(s)}</button>`).join('') + '<button type="button" class="new" data-new>+ Новый раздел</button>';
    };
    box.onclick = e => {
      if (e.target.closest('[data-new]')) {
        box.innerHTML = '<div class="row" style="width:100%"><input data-in placeholder="Название раздела" style="flex:1"><button type="button" class="primary" data-ok>Добавить</button><button type="button" data-cancel>✕</button></div>';
        const inp = box.querySelector('[data-in]'); inp.focus();
        const ok = () => { const n = inp.value.trim(); if (n) { if (!sections.includes(n)) { sections.push(n); saveSections(); } set(n); } draw(); renderHome(); };
        inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); ok(); } };
        box.querySelector('[data-ok]').onclick = ev => { ev.stopPropagation(); ok(); };
        box.querySelector('[data-cancel]').onclick = ev => { ev.stopPropagation(); draw(); };
        return;
      }
      const b = e.target.closest('[data-v]'); if (b) { set(b.dataset.v); draw(); }
    };
    draw();
  }
  // p: { title, sub, docs } — перенос материалов; { files } — добавление файлов; rename: true — правка прибора целиком
  function placeSheet(p) {
    const first = p.docs && p.docs[0];
    let sec = p.files ? (p.section || '') : (first && first.section) || '', dev = p.files ? (p.device || '') : (first && first.device) || '';
    const names = p.files ? `<ul class="flist">${p.files.map(f => `<li>${esc(f.name)}</li>`).join('')}</ul>` : '';
    openSheet(`<h3>${esc(p.title || 'Куда положить')}</h3>${p.sub ? `<p class="sub">${esc(p.sub)}</p>` : ''}${names}
      <label class="lbl">Раздел</label><div class="chips" id="shSec"></div>
      <label class="lbl" for="shDev">${p.rename ? 'Название прибора' : 'Прибор'} <i>${p.rename ? '' : 'необязательно'}</i></label><input id="shDev" list="devNames" value="${esc(dev)}" placeholder="Метран-150, Fisher DVC6200…">
      <div class="chips devchips" id="shDevs"></div>
      <div class="foot"><button type="button" data-a="no">Отмена</button><button type="button" class="primary" data-a="ok">${p.files ? `Добавить ${p.files.length > 1 ? p.files.length : ''}`.trim() : 'Сохранить'}</button></div>`, sh => {
      const inp = sh.querySelector('#shDev'), devBox = sh.querySelector('#shDevs');
      const drawDevs = () => {
        // быстрый выбор: приборы выбранного раздела
        const ds = [...devices().values()].filter(v => !sec || v.docs.some(d => d.section === sec)).sort((a, b) => ru(a.name, b.name)).slice(0, 12);
        devBox.innerHTML = (p.rename ? '' : `<button type="button" data-d="" aria-pressed="${!inp.value.trim()}">Без прибора</button>`) + ds.map(v => `<button type="button" data-d="${esc(v.name)}" aria-pressed="${devKey(inp.value) === devKey(v.name)}">${esc(v.name)}</button>`).join('');
      };
      secChips(sh.querySelector('#shSec'), () => sec, v => { sec = v; drawDevs(); }, { auto: !!p.files });
      devBox.onclick = e => { const b = e.target.closest('[data-d]'); if (b) { inp.value = b.dataset.d; drawDevs(); } };
      inp.oninput = drawDevs; drawDevs();
      sh.querySelector('.foot').addEventListener('click', async e => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'no') { back(); return; }
        dev = inp.value.trim();
        if (p.files) { back(); addFilesTo(p.files, sec, dev); return; }
        const devName = dev ? (devices().get(devKey(dev)) || { name: dev }).name : '';   // то же название, что уже есть
        if (!sec && devName && !p.rename) sec = sectionOfDevice(devName);
        for (const d of p.docs) { d.section = sec || undefined; d.device = devName || undefined; await B.update(d); }
        if (p.rename && curDev) curDev = devName || null;
        back(); toast(p.docs.length > 1 ? `Обновлено материалов: ${p.docs.length}.` : 'Сохранено.', 'ok');
      });
    });
  }

  /* ---------- добавление ---------- */
  let preset = null;
  function addMenu(p) {
    preset = p || { section: realSection(ui.section), device: '' };
    const where = [preset.section, preset.device].filter(Boolean).join(' · ');
    const N = B.native;
    openSheet(`<h3>Добавить${where ? ` — ${esc(where)}` : ''}</h3><p class="sub">${N ? 'Файлы не копируются: справочник запоминает, где они лежат, и хранит только текст для поиска.' : 'Файлы читаются и распознаются на этом телефоне.'}</p><div class="acts tiles">
      ${N ? act('nfiles', IC.doc, 'Файлы с телефона', 'PDF, TXT, фото — пачкой, остаются на месте') + act('folder', IC.folder, 'Папка', 'вся, без копий') : act('files', IC.doc, 'Файлы', 'можно сразу пачкой')}${act('cam', IC.cam, 'Камера', 'шильдик, схема, щит')}
      ${act('note', IC.note, 'Заметка', 'запись с объекта')}${act('fault', IC.wrench, 'Неисправность', 'и как устранили')}</div>
      <p class="cap" style="margin:14px 2px 6px">Что найдётся поиском</p><div class="findable">
      <div><i></i><span>PDF с текстом, TXT, заметки<small>по содержимому — с разделом и страницей</small></span></div>
      <div><i class="${B.hasOcr ? '' : 'w'}"></i><span>Сканы и фото<small>${B.hasOcr ? 'после распознавания на телефоне, до него — по названию' : 'по названию; распознавание не загрузилось'}</small></span></div></div>`, sh => {
      sh.querySelector('.acts').addEventListener('click', e => {
        const b = e.target.closest('[data-a]'); if (!b) return;
        const a = b.dataset.a;
        if (a === 'files') { $('#file').click(); back(); }
        else if (a === 'nfiles') closeThen(pickPhoneFiles);
        else if (a === 'folder') closeThen(pickFolder);
        else if (a === 'cam') { $('#cam').click(); back(); }
        else closeThen(() => openEditor(null, { type: a, section: preset.section, device: preset.device }));
      });
    });
  }
  const pick = e => { const l = [...e.target.files]; e.target.value = ''; return l; };
  $('#file').addEventListener('change', async e => {
    let l = pick(e);
    // пакет обмена .toir.json среди выбранных — принимается, остальное ложится в справочник как обычно
    const packs = l.filter(f => /\.json$/i.test(f.name)); l = l.filter(f => !/\.json$/i.test(f.name));
    for (const f of packs) await importPackFile(f);
    if (l.length) placeSheet({ files: l, section: preset ? preset.section : realSection(ui.section), device: preset ? preset.device : '', title: 'Куда положить', sub: 'Обязательно только выбрать файлы — раздел можно определить по тексту и поменять потом.' });
  });
  $('#cam').addEventListener('change', e => { const l = pick(e); if (l.length) addFilesTo(l, preset ? preset.section : realSection(ui.section), preset ? preset.device : ''); });
  /* APK: файлы и папки телефона без копии */
  const SUPPORTED = f => /\.(pdf|txt|md|jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(f.name) || /^(application\/pdf|text\/plain|image\/)/.test(f.mime || '');
  const linkedUris = () => { const m = new Map(); for (const d of docs.values()) if (d.src) m.set(d.src.uri, d); return m; };
  async function pickPhoneFiles() {
    const list = await B.native.pickFiles(true); if (!list || !list.length) return;
    const have = linkedUris(), fresh = list.filter(f => !have.has(f.uri));
    if (!fresh.length) { toast('Эти файлы уже в справочнике.', ''); return; }
    placeSheet({ files: fresh, section: preset ? preset.section : realSection(ui.section), device: preset ? preset.device : '', title: 'Куда положить', sub: `Файлы остаются на телефоне, в справочнике — только текст для поиска.${fresh.length < list.length ? ` Уже были: ${list.length - fresh.length}.` : ''}` });
  }
  async function pickFolder() {
    const f = await B.native.pickFolder(); if (!f) return;
    const all = B.native.listFolder(f.uri);
    if (!all) { toast('Папку прочитать не получилось — выберите её ещё раз.', 'err'); return; }
    const files = all.filter(SUPPORTED), have = linkedUris(), fresh = files.filter(x => !have.has(x.uri));
    renderSetFolders();
    if (!fresh.length) { toast(files.length ? `В папке «${f.name}» новых файлов нет.` : `В папке «${f.name}» нет PDF, TXT и фото.`, ''); return; }
    placeSheet({ files: fresh, section: '', device: '', title: `Папка «${f.name}»`, sub: `Файлов: ${fresh.length}${files.length > fresh.length ? ` (ещё ${files.length - fresh.length} уже в справочнике)` : ''}. Файлы остаются на месте. Если вложенная папка называется как раздел, файлы лягут в него, остальные — по тексту.` });
  }
  // «Обновить»: новые файлы папки — в справочник, изменённые — перечитать, пропавшие — отметить
  async function rescanFolder(f) {
    const all = B.native.listFolder(f.uri);
    if (!all) { toast(`Нет доступа к папке «${f.name}». Подключите её заново.`, 'err'); return; }
    const files = all.filter(SUPPORTED), have = linkedUris(), seen = new Set();
    let changedN = 0;
    for (const x of files) {
      const d = have.get(x.uri); if (!d) continue; seen.add(x.uri);
      if ((x.size && d.src.size && x.size !== d.src.size) || (x.modified && d.src.modified && x.modified !== d.src.modified)) { try { await B.refreshLinked(d, x); changedN++; } catch (e) {} }
      else if (d.missing) { delete d.missing; await B.update(d); }
    }
    let gone = 0;
    for (const d of docs.values()) if (d.src && d.src.folder === f.uri && !seen.has(d.src.uri) && !files.some(x => x.uri === d.src.uri)) { if (!d.missing) { d.missing = true; await B.update(d); } gone++; }
    const fresh = files.filter(x => !have.has(x.uri));
    if (fresh.length) await addFilesTo(fresh, '', '');
    toast(`Папка «${f.name}»: новых ${fresh.length}, перечитано ${changedN}${gone ? `, не найдено ${gone}` : ''}.`, 'ok');
  }
  // раздел по вложенной папке: «Давление/Метран-150» → раздел «Давление», если такой есть
  function sectionFromPath(doc) {
    const top = doc.src && doc.src.path ? doc.src.path.split('/')[0].trim().toLowerCase() : '';
    return top ? sections.find(x => x.toLowerCase() === top) || '' : '';
  }
  async function addFilesTo(list, sec, dev) {
    const devName = dev ? (devices().get(devKey(dev)) || { name: dev }).name : '';
    if (!sec && devName) sec = sectionOfDevice(devName);
    let auto = 0;
    const added = await B.addFiles(list, { section: sec, device: devName }, doc => { if (!doc.section) { const g = sectionFromPath(doc) || guessSection(doc); if (g) { doc.section = g; doc.sectionAuto = true; auto++; } } });
    syncSections(); renderHome();
    if (added.length > 1 || auto) {
      const noSec = added.filter(d => !d.section).length;
      toast(`Добавлено: ${added.length}.${auto ? ` Раздел по тексту: ${auto}.` : ''}${noSec ? ` Без раздела: ${noSec}.` : ''} Поменять — «⋯» у материала.`, 'ok');
    }
  }

  /* ---------- заметка и неисправность ---------- */
  let curNote = null;
  function openNote(id) { curNote = id; push('noteScreen', () => { curNote = null; }); renderNote(); $('#noteScreen').scrollTop = 0; }
  function renderNote() {
    const d = curNote && docs.get(curNote); if (!d) { if (curNote && top() === 'noteScreen') back(); return; }
    const n = d.note || { type: 'note', text: (d.pages || [''])[0] }, k = kindOf(d);
    $('#nName').textContent = d.name; $('#nMeta').textContent = [d.section || 'без раздела', d.device, day(d.changed || d.added)].filter(Boolean).join(' · ');
    const f = (h, t, cls) => (t && t.trim() ? `<div class="nfield${cls ? ' ' + cls : ''}"><h4>${esc(h)}</h4><div>${esc(t.trim())}</div></div>` : '');
    let html = `<div class="ntop">${pillsOf(d, { sec: true }).replace(/^<span class="pills">|<\/span>$/g, '')}${d.section ? `<span class="pill">${esc(d.section)}</span>` : ''}${d.device ? `<span class="pill acc">${esc(d.device)}</span>` : ''}</div>`;
    if (n.type === 'fault') {
      html += f('Описание', n.desc) + ((n.fix || '').trim() ? f('Устранение и причины', n.fix) : `<div class="nfield open"><h4>Устранение и причины</h4><div>Пока не найдено. Допишите, когда разберётесь, — неисправность перейдёт в «Устранения».</div></div>`);
      html += f('Инструменты и запчасти', n.tools) + f('Меры безопасности', n.safety) + f('Условия эксплуатации', n.cond);
    } else html += f(n.title ? n.title : 'Текст', n.text || (d.pages || [''])[0]);
    html += `<div class="nacts"><button type="button" class="primary" id="nEdit">${IC.edit}${k === 'open' ? 'Дописать устранение' : 'Изменить'}</button>${d.device ? `<button type="button" id="nDev">${IC.dev}${esc(d.device)}</button>` : ''}</div>`;
    $('#nBody').innerHTML = html;
    $('#nEdit').onclick = () => openEditor(d, k === 'open' ? { focus: 'eFix' } : {});
    if ($('#nDev')) $('#nDev').onclick = () => openDevice(d.device);
  }
  $('#nMore').addEventListener('click', () => { if (curNote) materialSheet(curNote); });

  const DRAFT = 'toir-chernovik';
  let ed = null, draftT = 0;
  const F = ['eTitle', 'eText', 'eDesc', 'eFix', 'eTools', 'eSafety', 'eCond'];
  function openEditor(d, init = {}) {
    const n = d && d.note ? d.note : d ? { type: 'note', text: (d.pages || [''])[0], title: d.name } : null;
    ed = { id: d ? d.id : null, type: n ? n.type : init.type || 'note', section: d ? d.section || '' : init.section || '', device: d ? d.device || '' : init.device || '' };
    const vals = { eTitle: n && n.title || '', eText: n && n.text || '', eDesc: n && n.desc || '', eFix: n && n.fix || '', eTools: n && n.tools || '', eSafety: n && n.safety || '', eCond: n && n.cond || '' };
    let restored = false;
    if (!d) { const dr = store.get(DRAFT, null); if (dr && F.some(k => (dr[k] || '').trim())) { F.forEach(k => { vals[k] = dr[k] || ''; }); if (dr.type) ed.type = init.type || dr.type; restored = true; } }
    F.forEach(k => { $('#' + k).value = vals[k]; });
    $('#eDev').value = ed.device;
    ed.restored = restored;
    setType(ed.type);
    secChips($('#eSec'), () => ed.section, v => { ed.section = v; });
    push('editScreen', () => { ed = null; });
    $('#editScreen').scrollTop = 0;
    const fo = init.focus || (ed.type === 'fault' ? 'eDesc' : 'eText'); setTimeout(() => { const el = $('#' + fo); if (el && !d) el.focus(); else if (init.focus && el) el.focus(); }, 60);
  }
  function setType(t) {
    if (ed) ed.type = t;
    document.querySelectorAll('#eType button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === t)));
    document.querySelectorAll('#eForm [data-for]').forEach(x => { x.hidden = x.dataset.for !== t; });
    edLabels();
  }
  // заголовок, строка черновика и подпись кнопки «Сохранить» — по виду записи и заполненному устранению
  function edLabels() {
    if (!ed) return;
    const fault = ed.type === 'fault';
    $('#eHead').textContent = ed.id ? (fault ? 'Неисправность' : 'Заметка') : fault ? 'Новая неисправность' : 'Новая заметка';
    const dr = $('#eDraft');
    dr.className = ed.id ? '' : 'ok';
    dr.innerHTML = ed.id ? 'Изменения запишутся по кнопке внизу' : `${OK_SVG}${ed.restored ? 'Восстановлен черновик' : 'Черновик сохраняется на телефоне'}`;
    $('#eSaveT').textContent = !fault ? 'Сохранить заметку' : $('#eFix').value.trim() ? 'Сохранить неисправность' : 'Сохранить как нерешённую';
  }
  $('#eFix').addEventListener('input', edLabels);
  $('#eType').addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b || !ed || b.dataset.t === ed.type) return;
    // текст при переключении не теряется: описание ↔ текст заметки
    if (b.dataset.t === 'fault' && !$('#eDesc').value.trim()) $('#eDesc').value = $('#eText').value;
    if (b.dataset.t === 'note' && !$('#eText').value.trim()) $('#eText').value = [$('#eDesc').value, $('#eFix').value].filter(x => x.trim()).join('\n\n');
    setType(b.dataset.t); saveDraft();
  });
  function saveDraft() { if (!ed || ed.id) return; clearTimeout(draftT); draftT = setTimeout(() => { const v = { type: ed.type }; F.forEach(k => { v[k] = $('#' + k).value; }); store.set(DRAFT, v); }, 400); }
  $('#eForm').addEventListener('input', saveDraft);
  $('#eForm').addEventListener('submit', e => e.preventDefault());
  $('#eSave').addEventListener('click', async () => {
    if (!ed) return;
    const v = k => $('#' + k).value;
    let n;
    if (ed.type === 'fault') { if (!v('eDesc').trim()) { $('#eDesc').focus(); toast('Опишите неисправность.', 'warn'); return; } n = { type: 'fault', desc: v('eDesc'), fix: v('eFix'), tools: v('eTools'), safety: v('eSafety'), cond: v('eCond') }; }
    else { if (!v('eText').trim() && !v('eTitle').trim()) { $('#eText').focus(); toast('Запишите текст заметки.', 'warn'); return; } n = { type: 'note', title: v('eTitle'), text: v('eText') }; }
    const devIn = $('#eDev').value.trim(), devName = devIn ? (devices().get(devKey(devIn)) || { name: devIn }).name : '';
    const isNew = !ed.id;
    const { doc, kept } = await B.saveNote(n, { section: ed.section || (devName ? sectionOfDevice(devName) : ''), device: devName }, ed.id);
    if (isNew) { clearTimeout(draftT); store.set(DRAFT, null); }
    syncSections();
    closeThen(() => { toast(`${n.type === 'fault' ? 'Неисправность' : 'Заметка'} «${doc.name}» сохранена${kept ? '' : ' до закрытия приложения'}.`, kept ? 'ok' : 'warn'); if (isNew && !isOpen('devScreen')) openNote(doc.id); });
  });

  /* ---------- разделы: новый, переименовать, удалить ---------- */
  function newSectionSheet(done) {
    openSheet(`<h3>Новый раздел</h3><p class="sub">Один уровень: в разделе сразу приборы и материалы, например «Давление» — Метран-150, Rosemount 3051.</p><input id="shSecName" placeholder="Например: Пожарная сигнализация" aria-label="Название раздела"><div class="foot"><button type="button" data-a="no">Отмена</button><button type="button" class="primary" data-a="ok">Добавить</button></div>`, sh => {
      const inp = sh.querySelector('#shSecName'); inp.focus();
      const ok = () => { const n = inp.value.trim(); if (!n) { inp.focus(); return; } if (!sections.includes(n)) { sections.push(n); saveSections(); } back(); done && done(n); renderHome(); renderSetSections(); };
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
      sh.querySelector('.foot').addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (!a) return; if (a.dataset.a === 'ok') ok(); else back(); });
    });
  }
  function sectionSheet(name) {
    const n = [...docs.values()].filter(d => d.section === name).length;
    openSheet(`<h3>Раздел «${esc(name)}»</h3><p class="sub">${n ? `${n} ${plural(n, 'материал', 'материала', 'материалов')}` : 'Пустой раздел'}</p><input id="shSecName" value="${esc(name)}" aria-label="Название раздела">
      <div class="row" style="margin-top:10px"><button type="button" class="danger" data-a="del">Удалить раздел</button><button type="button" data-a="left">← Левее</button><button type="button" data-a="right">Правее →</button></div>
      <div class="foot"><button type="button" data-a="no">Отмена</button><button type="button" class="primary" data-a="ok">Сохранить</button></div>`, sh => {
      const inp = sh.querySelector('#shSecName');
      sh.addEventListener('click', async e => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        const i = sections.indexOf(name);
        if (a.dataset.a === 'no') back();
        else if (a.dataset.a === 'left' || a.dataset.a === 'right') {
          const j = i + (a.dataset.a === 'left' ? -1 : 1); if (i < 0 || j < 0 || j >= sections.length) return;
          [sections[i], sections[j]] = [sections[j], sections[i]]; saveSections(); renderHome(); renderSetSections();
        } else if (a.dataset.a === 'del') {
          if (!a.classList.contains('arm')) { a.classList.add('arm'); a.textContent = n ? `Удалить? ${n} — в «Без раздела»` : 'Точно удалить?'; return; }
          sections.splice(i, 1); saveSections();
          for (const d of docs.values()) if (d.section === name) { d.section = undefined; await B.update(d); }
          if (ui.section === name) { ui.section = ''; store.set('toir-razdel', ''); }
          back(); renderHome(); renderSetSections(); toast(`Раздел «${name}» удалён.`, 'ok');
        } else if (a.dataset.a === 'ok') {
          const nn = inp.value.trim(); if (!nn || nn === name) { back(); return; }
          if (sections.includes(nn)) sections.splice(i, 1); else sections[i] = nn;      // такое название уже есть — разделы сливаются
          saveSections();
          for (const d of docs.values()) if (d.section === name) { d.section = nn; await B.update(d); }
          if (ui.section === name) { ui.section = nn; store.set('toir-razdel', nn); }
          back(); renderHome(); renderSetSections(); toast('Раздел переименован.', 'ok');
        }
      });
    });
  }

  /* ---------- поиск: экран с подсказками ---------- */
  const HIST = 'toir-istoriya';
  let hist = store.get(HIST, []); if (!Array.isArray(hist)) hist = [];
  const TYPICAL = ['как выставить ноль', 'схема подключения', 'напряжение питания', 'коды ошибок', 'не включается', 'нет связи HART', 'калибровка', 'ток 22 мА', 'перемычка защиты от записи', 'межповерочный интервал'];
  let scope = null, last = null, sugOn = true, qTimer = 0;
  function remember(q) { q = q.trim(); if (q.length < 2) return; hist = [q, ...hist.filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 30); store.set(HIST, hist); }
  // viaSwap — вместо открытой шторки (кнопка «Искать в нём»): тот же шаг истории, фокус в том же касании
  function openSearch(sc, viaSwap) {
    scope = sc || null; sugOn = true; last = null;
    if (viaSwap && top() === 'sheet') swap('searchScreen'); else push('searchScreen');
    $('#searchScreen').scrollTop = 0;
    $('#q').value = ''; $('#qClear').hidden = true; $('#results').innerHTML = ''; $('#understood').innerHTML = '';
    $('#q').placeholder = scope ? `Вопрос по «${scope.name}»…` : 'Спросите своими словами…';
    renderScope(); suggest(); $('#q').focus();
  }
  function scopeIds() {
    if (!scope) return null;
    const ids = new Set();
    for (const d of docs.values()) if (scope.type === 'doc' ? d.id === scope.id : scope.type === 'device' ? devKey(d.device) === devKey(scope.name) : d.section === scope.name) ids.add(d.id);
    return ids;
  }
  function renderScope() {
    const box = $('#scope');
    if (scope) box.innerHTML = `<button type="button" class="chip" data-sc="off">${scope.type === 'device' ? 'Прибор' : scope.type === 'doc' ? 'Документ' : 'Раздел'}: ${esc(scope.name)} ${IC.x}</button>`;
    else if (realSection(ui.section)) box.innerHTML = `<button type="button" class="chip off" data-sc="sec">Только в «${esc(ui.section)}»</button>`;
    else box.innerHTML = '';
  }
  $('#scope').addEventListener('click', e => {
    const b = e.target.closest('[data-sc]'); if (!b) return;
    scope = b.dataset.sc === 'sec' ? { type: 'section', name: ui.section } : null;
    renderScope(); suggest(); if ($('#q').value.trim()) run(); $('#q').focus();
  });
  // заголовки разделов документов — для подсказок; пересобираются при изменении библиотеки
  let heads = null;
  function headIndex() {
    if (heads) return heads;
    if (E.dirty) E.build();
    const seen = new Set(); heads = [];
    (E.chunks || []).forEach((c, ci) => {
      if (!c.title || c.kind === 'note') return;
      const t = [c.title, c.sub].filter(Boolean).join(' › '), key = c.docId + '|' + t; if (seen.has(key)) return; seen.add(key);
      heads.push({ c, ci, t, toks: tokenize(t).map(x => x.t) });
    });
    return heads;
  }
  const qToks = q => tokenize(q).map(x => x.t);
  const stemOf = w => { try { return stem(w); } catch (e) { return w; } }, famOf = w => { try { return family ? family(w) : stemOf(w); } catch (e) { return stemOf(w); } };
  // слово вопроса совпадает со словом заголовка: последнее (недописанное) — по началу, остальные — по основе
  function tokMatch(qt, w, partial) {
    if (partial) return w.startsWith(qt) || (qt.length >= 4 && w.startsWith(stemOf(qt)));
    const s = stemOf(qt), f = famOf(qt);
    return w === qt || w.startsWith(s) || stemOf(w) === s || (f.length >= 4 && w.startsWith(f));
  }
  function matches(qt, toks, partial) { return qt.length && qt.every((t, i) => toks.some(w => tokMatch(t, w, partial && i === qt.length - 1))); }
  function hl(text, qt, partial) {
    const tk = tokenize(text); let out = '', cur = 0;
    for (const x of tk) if (qt.some((t, i) => tokMatch(t, x.t, partial && i === qt.length - 1))) { out += esc(text.slice(cur, x.s)) + '<em>' + esc(text.slice(x.s, x.e)) + '</em>'; cur = x.e; }
    return out + esc(text.slice(cur));
  }
  const sgRow = (kind, icon, html, sub, data, fill) => `<div class="sg" data-kind="${kind}" ${data}><span class="gl">${icon}</span><span class="st"><b>${html}</b>${sub ? `<span>${sub}</span>` : ''}</span>${fill ? `<button type="button" class="fill" data-fill="${esc(fill)}" aria-label="Подставить в строку">${IC.fill}</button>` : ''}</div>`;
  function suggest() {
    const box = $('#sugg'), q = $('#q').value, qt = qToks(q), partial = !/\s$/.test(q);
    if (!sugOn) { box.innerHTML = ''; return; }
    if (!docs.size) { box.innerHTML = '<div class="nothing">Справочник пуст. Добавьте документы кнопкой «+» на главном экране — тогда здесь появятся подсказки по их разделам.</div>'; return; }
    const ids = scopeIds();
    let html = '';
    if (!qt.length) {
      // поиск в документе или приборе: сразу видно, где ищем, — его разделы по порядку
      if (scope && scope.type !== 'section') {
        const ids2 = scopeIds(), hs = headIndex().filter(h => ids2.has(h.c.docId)).slice(0, scope.type === 'doc' ? 60 : 24);
        const d0 = scope.type === 'doc' ? docs.get(scope.id) : null;
        html += `<div class="sg-h">${scope.type === 'doc' ? 'Содержание документа' : 'Разделы документов прибора'}</div>` + (hs.length ? hs.map(h => sgRow('head', IC.sec, esc(h.t), `${scope.type === 'doc' ? '' : esc(h.c.docName) + ' · '}${h.c.kind === 'pdf' && h.c.pages && h.c.pages.length ? `с. ${h.c.pages[0]}` : ''}`, `data-ci="${h.ci}"`)).join('')
          : `<div class="nothing">${d0 && d0.kind === 'pdf' && !(d0.pages || []).some(t => t && t.trim()) ? 'В документе нет текстового слоя — распознайте его («⋯» → «Распознать»), тогда появится содержание.' : 'Заголовков разделов не нашлось — пишите вопрос, поиск идёт по всему тексту.'}</div>`);
      }
      const h = hist.slice(0, scope && scope.type !== 'section' ? 3 : 6);
      if (h.length) html += '<div class="sg-h">Недавние</div>' + h.map(x => sgRow('q', IC.hist, esc(x), '', `data-q="${esc(x)}"`, x)).join('');
      html += '<div class="sg-h">Частые вопросы</div><div class="qchips">' + TYPICAL.map(x => `<button type="button" data-q="${esc(x)}">${esc(x)}</button>`).join('') + '</div>';
      if (!scope) {
        const ds = [...devices().values()].sort((a, b) => b.docs.length - a.docs.length || ru(a.name, b.name)).slice(0, 6);
        if (ds.length) html += '<div class="sg-h">Искать в приборе</div>' + ds.map(v => sgRow('dev', IC.dev, esc(v.name), `${v.docs.length} ${plural(v.docs.length, 'материал', 'материала', 'материалов')}`, `data-dev="${esc(v.name)}"`)).join('');
      }
      box.innerHTML = html; return;
    }
    const textHits = [], seen = new Set();
    for (const x of hist) if (textHits.length < 3 && matches(qt, qToks(x), partial) && x.toLowerCase() !== q.trim().toLowerCase()) { textHits.push(sgRow('q', IC.hist, hl(x, qt, partial), '', `data-q="${esc(x)}"`, x)); seen.add(x.toLowerCase()); }
    for (const x of TYPICAL) if (textHits.length < 5 && !seen.has(x.toLowerCase()) && matches(qt, qToks(x), partial)) textHits.push(sgRow('q', IC.q, hl(x, qt, partial), '', `data-q="${esc(x)}"`, x));
    // приборы и документы по названию — искать только в них
    const devHits = [];
    if (!scope || scope.type === 'section') {
      for (const v of devices().values()) if (devHits.length < 3 && matches(qt, qToks(v.name), partial) && (!ids || v.docs.some(d => ids.has(d.id)))) devHits.push(sgRow('dev', IC.dev, hl(v.name, qt, partial), 'искать в приборе', `data-dev="${esc(v.name)}"`));
      for (const d of docs.values()) if (devHits.length < 4 && !d.device && d.kind !== 'note' && (!ids || ids.has(d.id)) && matches(qt, qToks(d.name), partial)) devHits.push(sgRow('doc', IC.doc, hl(d.name, qt, partial), 'искать в документе', `data-doc="${esc(d.id)}"`));
    }
    // заголовки разделов: открыть раздел сразу
    const hs = [];
    for (const h of headIndex()) {
      if (ids && !ids.has(h.c.docId)) continue;
      if (!matches(qt, h.toks, partial)) continue;
      const startsWith = h.toks[0] && tokMatch(qt[0], h.toks[0], partial && qt.length === 1) ? 1 : 0;
      hs.push({ h, sc: startsWith * 2 - h.toks.length / 20 });
    }
    hs.sort((a, b) => b.sc - a.sc);
    const headHits = hs.slice(0, 5).map(({ h }) => sgRow('head', IC.sec, hl(h.t, qt, partial), `${esc(h.c.docName)}${h.c.kind === 'pdf' && h.c.pages && h.c.pages.length ? ` · с. ${h.c.pages[0]}` : ''}`, `data-ci="${h.ci}"`));
    if (textHits.length) html += textHits.join('');
    if (devHits.length) html += devHits.join('');
    if (headHits.length) html += '<div class="sg-h">Разделы документов</div>' + headHits.join('');
    box.innerHTML = html;
  }
  $('#sugg').addEventListener('click', e => {
    const f = e.target.closest('[data-fill]');
    if (f) { const q = $('#q'); q.value = f.dataset.fill + ' '; q.focus(); $('#qClear').hidden = false; suggest(); return; }
    const r = e.target.closest('[data-q],[data-dev],[data-doc],[data-ci]'); if (!r) return;
    if (r.dataset.q !== undefined) { $('#q').value = r.dataset.q; submit(); }
    else if (r.dataset.dev !== undefined) { scope = { type: 'device', name: r.dataset.dev }; afterScope(); }
    else if (r.dataset.doc !== undefined) { const d = docs.get(r.dataset.doc); if (d) { scope = { type: 'doc', id: d.id, name: d.name }; afterScope(); } }
    else if (r.dataset.ci !== undefined) { const c = E.chunks[+r.dataset.ci]; if (c) { remember($('#q').value); openResult({ chunk: c, marks: new Set(), page: (c.pages || [])[0], passage: '' }); } }
  });
  function afterScope() {
    // слова названия прибора из строки убираются: дальше — вопрос по прибору
    const q = $('#q'); q.value = ''; $('#qClear').hidden = true; $('#results').innerHTML = ''; $('#understood').innerHTML = '';
    q.placeholder = `Вопрос по «${scope.name}»…`; renderScope(); sugOn = true; suggest(); q.focus();
  }
  function submit() { clearTimeout(qTimer); const q = $('#q').value.trim(); if (!q) return; sugOn = false; suggest(); remember(q); run(); $('#q').blur(); }
  $('#sForm').addEventListener('submit', e => { e.preventDefault(); submit(); });
  $('#q').addEventListener('input', () => { sugOn = true; $('#qClear').hidden = !$('#q').value; suggest(); clearTimeout(qTimer); qTimer = setTimeout(run, 350); });
  $('#q').addEventListener('focus', () => { if (!sugOn) { sugOn = true; suggest(); } });
  $('#qClear').addEventListener('click', () => { $('#q').value = ''; $('#qClear').hidden = true; $('#results').innerHTML = ''; $('#understood').innerHTML = ''; last = null; sugOn = true; suggest(); $('#q').focus(); });
  const title = c => [c.title || (c.kind === 'pdf' ? 'Начало документа' : c.kind === 'image' ? 'Текст на фото' : (c.text || '').split('\n')[0].slice(0, 80)), c.sub].filter(Boolean).join(' › ');
  const pageBadge = (c, p) => c.kind === 'note' ? '<span class="pg">запись</span>' : c.kind === 'image' ? '<span class="pg ocr">фото</span>'
    : c.kind === 'pdf' ? `<span class="pg${c.ocr ? ' ocr' : ''}">с. ${p || (c.pages.length > 1 ? c.pages[0] + '–' + c.pages[c.pages.length - 1] : c.pages[0])}${c.ocr ? ' · распозн.' : ''}</span>` : '';
  const look = a => a.replace(/[авекмнорстух]/g, c => 'abekmhopctyx'['авекмнорстух'.indexOf(c)]);
  const chip = g => {
    const seen = new Set(), a = g.alts.filter(x => !seen.has(look(x)) && seen.add(look(x)));
    return `<span class="chip">${esc(a.slice(0, 3).join(' / '))}${a.length > 3 ? ` <span class="more">+${a.length - 3}</span>` : ''}${g.fz ? ` <span class="more" title="похожие слова в распознанном тексте">≈${g.fz.length}</span>` : ''}</span>`;
  };
  function run() {
    const q = $('#q').value.trim();
    if (!q || !docs.size) { $('#results').innerHTML = ''; $('#understood').innerHTML = ''; last = null; return; }
    const ids = scopeIds();
    last = E.search(q, ids ? 500 : 20);
    if (ids) { last.results = last.results.filter(x => ids.has(x.chunk.docId)).slice(0, 20); last.total = last.results.length; }
    const fixed = last.fixes.length ? 'Исправлено: ' + last.fixes.map(f => `<span class="chip fix">${esc(f.from)} → ${esc(f.to)}</span>`).join('') + ' ' : '';
    const kind = last.intents.length ? `<span class="chip kind">раздел: ${esc(last.intents.map(x => x.name).join(', '))}</span>` : '';
    $('#understood').innerHTML = last.groups.length ? fixed + 'Ищу: ' + last.groups.filter(g => !g.pseudo).map(chip).join('') + kind + `<span class="cnt">${last.total} фрагм. · ${last.ms} мс</span>` : 'В вопросе нет слов для поиска';
    $('#results').innerHTML = last.results.length ? last.results.map((x, i) => {
      const c = x.chunk, d = docs.get(c.docId) || {};
      return `<article class="res" data-i="${i}" tabindex="0"><div class="meta"><span>${esc(c.docName)}</span>${pageBadge(c, x.page)}</div><h3>${esc(title(c))}</h3><p>${x.snippet}</p><span class="sec">${esc([d.section || 'без раздела', d.device].filter(Boolean).join(' · '))}${x.fit === 2 ? ' · подходящий раздел' : ''}</span></article>`;
    }).join('') : `<p class="nothing">Ничего не нашлось${scope ? ` в «${esc(scope.name)}»` : ''}. Спросите другими словами${scope ? ', уберите ограничение' : ''} или добавьте синоним в словарь (Настройки).</p>`;
  }
  $('#results').addEventListener('click', e => { const a = e.target.closest('.res'); if (a && last) { remember($('#q').value); openResult(last.results[+a.dataset.i]); } });
  $('#results').addEventListener('keydown', e => { const a = e.target.closest('.res'); if (a && last && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openResult(last.results[+a.dataset.i]); } });

  /* ---------- просмотр: фрагмент и страница с подсветкой ---------- */
  let view = null;
  function openResult(x) {
    if (!x) return;
    const c = x.chunk, d = docs.get(c.docId); if (!d) return;
    if (d.kind === 'note') { openNote(d.id); return; }
    const words = new Set(); for (const p of x.marks) { const t = c.toks[1][p]; if (t) words.add(t.t); }
    // у PDF со сдвинутой кириллицей («Ɋɭɤɨɜɨɞɫɬɜɨ») движок ищет по починенному тексту — текстовый слой страницы чинится так же
    view = { d, x, page: x.page || (c.pages || [])[0] || 1, hlPage: x.page || (c.pages || [])[0] || 1, words, passage: flat(x.passage), unshift: c.kind === 'pdf' && shiftedCyr(d.pages) };
    showViewer();
  }
  function openDoc(d, page) { view = { d, x: null, page: page || 1, hlPage: 0, words: new Set(), passage: '', unshift: false }; showViewer(); }
  function showViewer() {
    const { d, x } = view;
    if (!isOpen('viewer')) push('viewer', () => { if (view && view.task) view.task.cancel(); view = null; });
    $('#viewer').scrollTop = 0;
    $('#vDoc').textContent = d.name;
    $('#vSec').textContent = x ? title(x.chunk) : [d.section || 'без раздела', d.device].filter(Boolean).join(' · ');
    $('#vFrag').hidden = !x || !x.marks.size && !x.passage;
    if (x) { $('#vText').innerHTML = E.markup(x.chunk, x.marks); $('#vText').classList.add('clamp'); requestAnimationFrame(() => { const t = $('#vText'); $('#vTextMore').hidden = t.scrollHeight <= t.clientHeight + 4; }); }
    const paged = d.kind === 'pdf' || d.kind === 'image';
    $('#vPdf').hidden = !paged;
    $('#vPlain').textContent = paged ? '' : (d.pages || []).join('\n\n').replace(/^## /gm, '');
    if (!paged && x) { $('#vFrag').hidden = false; $('#vTextMore').hidden = true; $('#vText').classList.remove('clamp'); }
    if (paged) drawPage();
  }
  $('#vTextMore').addEventListener('click', () => { $('#vText').classList.remove('clamp'); $('#vTextMore').hidden = true; });
  $('#vMore').addEventListener('click', () => { if (view) materialSheet(view.d.id); });
  $('#vSearch').addEventListener('click', () => { if (view) openSearch({ type: 'doc', id: view.d.id, name: view.d.name }); });
  const lit = (text, words) => tokenize(text).some(t => words.has(t.t));
  // строка страницы входит в показанный отрывок: сравнение без пробелов, переносов и знаков, строка не короче 4 букв и цифр
  const flat = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '');
  const inPassage = text => { const f = flat(text); return !!view.passage && f.length >= 4 && view.passage.includes(f); };
  // самый длинный участок подряд идущих строк из отрывка (между ними — не больше трёх чужих)
  function passageRun(list) {
    const ok = list.map(([t]) => (flat(t).length < 4 ? 0 : inPassage(t) ? 1 : -1));
    let best = [0, -1, 0], i = 0;
    while (i < ok.length) {
      if (ok[i] !== 1) { i++; continue; }
      let j = i, gap = 0, n = 0, end = i;
      for (; j < ok.length; j++) { if (ok[j] === 1) { n++; gap = 0; end = j; } else if (ok[j] === -1 && ++gap > 3) break; }
      if (n > best[2]) best = [i, end, n];
      i = end + 1;
    }
    return best[2] ? list.slice(best[0], best[1] + 1).filter((x, k) => ok[best[0] + k] === 1) : [];
  }
  function pickLines(list, pageNo) {
    if (!view || (!view.words.size && !view.passage)) return [];
    const own = pageNo === view.hlPage ? passageRun(list) : [];
    return own.length ? own : list.filter(([t]) => lit(t, view.words));
  }
  function highlight(g, W, H, rects) {
    g.save(); g.fillStyle = 'rgba(255, 214, 10, 0.35)'; g.strokeStyle = 'rgba(240, 162, 74, 0.95)'; g.lineWidth = Math.max(2, W / 500);
    for (const r of rects) {
      const q = r.length === 8 ? r : [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]];
      g.beginPath(); for (let i = 0; i < 8; i += 2) g[i ? 'lineTo' : 'moveTo'](q[i] * W, q[i + 1] * H); g.closePath(); g.fill(); g.stroke();
    }
    g.restore();
  }
  // страница PDF или фото на холст шириной targetW (не больше maxPx точек) с подсветкой найденного
  async function renderInto(cv, d, pageNo, targetW, maxPx) {
    const tok = cv._tok = (cv._tok || 0) + 1;
    const buf = await B.fileOf(d.id);
    if (!buf || (d.kind === 'pdf' && !B.hasPdf)) return false;
    const p = pageNo - 1, rects = [], lines = d.ocrLines && d.ocrLines[p];
    if (lines) for (const [, l] of pickLines(lines.map(l => [l.t, l]), pageNo)) rects.push(l.q || [l.x0, l.y0, l.x1, l.y1]);
    if (d.kind === 'image') {
      const bmp = await createImageBitmap(new Blob([buf], { type: d.mime || 'image/jpeg' }));
      if (tok !== cv._tok) { bmp.close && bmp.close(); return false; }
      let s = Math.min(1, targetW / bmp.width); if (bmp.width * bmp.height * s * s > maxPx) s = Math.sqrt(maxPx / (bmp.width * bmp.height));
      cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
      const g = cv.getContext('2d'); g.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close && bmp.close();
      highlight(g, cv.width, cv.height, rects);
      return true;
    }
    const pdf = await B.pdfOf(d.id, buf), page = await pdf.getPage(pageNo), s1 = page.getViewport({ scale: 1 });
    if (tok !== cv._tok) return false;
    let scale = targetW / s1.width; if (s1.width * s1.height * scale * scale > maxPx) scale = Math.sqrt(maxPx / (s1.width * s1.height));
    const vp = page.getViewport({ scale });
    if (cv._task) { try { cv._task.cancel(); } catch (e) {} }
    // рисуется на запасном холсте и переносится целиком: при листании нет пустого белого кадра
    const off = document.createElement('canvas'); off.width = Math.floor(vp.width); off.height = Math.floor(vp.height);
    const task = page.render({ canvasContext: off.getContext('2d'), viewport: vp }); cv._task = task;
    try { await task.promise; } finally { if (cv._task === task) cv._task = null; }
    if (tok !== cv._tok) return false;
    const tc = await page.getTextContent();
    const items = tc.items.filter(it => it.str && it.transform).map(it => [view && view.unshift ? unshiftCyr(it.str) : it.str, it]);
    for (const [, it] of pickLines(items, pageNo)) { const [x1, y1, x2, y2] = B.vpRect(vp, it); rects.push([x1 / off.width, y1 / off.height, x2 / off.width, y2 / off.height]); }
    if (tok !== cv._tok) return false;
    cv.width = off.width; cv.height = off.height;
    const g = cv.getContext('2d'); g.drawImage(off, 0, 0); off.width = off.height = 0;
    highlight(g, cv.width, cv.height, rects);
    return true;
  }
  async function drawPage() {
    if (!view) return;
    const d = view.d, n = Math.max((d.pages || []).length, 1), p = view.page - 1, img = d.kind === 'image';
    $('#vPg').textContent = img ? '' : `с. ${view.page} из ${n}`;
    $('#vPrev').hidden = $('#vNext').hidden = img;
    $('#vPrev').disabled = view.page <= 1; $('#vNext').disabled = view.page >= n;
    const plan = d.ocrPlan && d.ocrPlan.find(j => j.p === p);
    $('#vOcr').hidden = !B.hasOcr; $('#vOcr').textContent = plan && plan.done ? 'Распознать заново' : 'Распознать';
    const what = !plan ? '' : plan.kind === 'photo' ? 'Текст фото' : plan.kind === 'scan' ? 'Текст страницы' : 'Текст картинок на этой странице';
    $('#vNote').textContent = plan && plan.done && !plan.error ? `${what} распознан на телефоне (${plan.engine === 'pp' ? 'PP-OCRv5' : 'Tesseract'}${plan.sec ? ', ' + plan.sec + ' с' : ''}) — возможны ошибки в буквах.` : '';
    const box = $('#vBox'), cv = $('#vCanvas'), dpr = window.devicePixelRatio || 1;
    try {
      const ok = await renderInto(cv, d, view.page, (box.clientWidth || 360) * dpr, 9e6);
      if (ok === false && !(await B.fileOf(d.id))) {
        box.hidden = true;
        $('#vNote').textContent = d.src ? `Файл «${d.src.name}» не найден на месте — его переместили, переименовали или удалили. Выше текст найденного фрагмента.` : 'Страницу показать не получилось — файла нет на устройстве. Выше текст найденного фрагмента.';
        $('#vRelink').hidden = !(d.src && B.native);
        return;
      }
      box.hidden = false; $('#vRelink').hidden = true;
    } catch (e) { if (!e || e.name !== 'RenderingCancelledException') { $('#vNote').textContent = 'Страницу показать не получилось — выше текст найденного фрагмента.'; console.warn(e); } }
  }
  $('#vPrev').addEventListener('click', () => { if (view && view.page > 1) { view.page--; drawPage(); } });
  $('#vNext').addEventListener('click', () => { if (view && view.page < view.d.pages.length) { view.page++; drawPage(); } });
  $('#vOcr').addEventListener('click', async () => {
    if (!view) return; const d = view.d;
    $('#vOcr').disabled = true; $('#vNote').textContent = 'Распознаю страницу…';
    await B.recognizePage(d.id, view.page - 1); $('#vOcr').disabled = false;
    if (view) drawPage();
  });
  $('#vBox').addEventListener('click', openFull);
  $('#vRelink').addEventListener('click', () => { if (view) relinkDoc(view.d); });

  /* ---------- страница на весь экран: щипок, два касания, перетаскивание, свайп ---------- */
  const fz = { s: 1, tx: 0, ty: 0, bw: 0, bh: 0, W: 0, H: 0 };
  const fWrap = $('#fWrap'), fStage = $('#fStage');
  function openFull() {
    if (!view) return;
    $('#full').classList.remove('bare');
    push('full', () => { if (isOpen('viewer') && view) drawPage(); });
    renderFull();
  }
  async function renderFull() {
    if (!view) return;
    const d = view.d, n = Math.max((d.pages || []).length, 1), img = d.kind === 'image';
    $('#fTitle').textContent = d.name; $('#fPg').textContent = img ? '' : `${view.page} / ${n}`;
    $('#fPrev').hidden = $('#fNext').hidden = img; $('#fPrev').disabled = view.page <= 1; $('#fNext').disabled = view.page >= n;
    const W = innerWidth, H = innerHeight, dpr = window.devicePixelRatio || 1, cv = $('#fCanvas');
    try {
      // запас на приближение: холст в 2,5 раза шире экрана, но не больше 12 млн точек (предел холста на iPhone — 16,7 млн)
      const ok = await renderInto(cv, d, view.page, Math.min(4096, W * dpr * 2.5), 12e6);
      if (!ok) return;
    } catch (e) { if (!e || e.name !== 'RenderingCancelledException') toast('Страницу показать не получилось.', 'err'); return; }
    const a = cv.width / cv.height; let bw = W, bh = W / a; if (bh > H) { bh = H; bw = H * a; }
    Object.assign(fz, { bw, bh, W, H }); fWrap.style.width = bw + 'px'; fWrap.style.height = bh + 'px';
    fit();
  }
  function fit() { fz.s = 1; fz.tx = (fz.W - fz.bw) / 2; fz.ty = (fz.H - fz.bh) / 2; apply(); }
  function clampT() {
    const cw = fz.bw * fz.s, ch = fz.bh * fz.s;
    fz.tx = cw <= fz.W ? (fz.W - cw) / 2 : Math.min(0, Math.max(fz.W - cw, fz.tx));
    fz.ty = ch <= fz.H ? (fz.H - ch) / 2 : Math.min(0, Math.max(fz.H - ch, fz.ty));
  }
  function apply(anim) { clampT(); fWrap.style.transition = anim ? 'transform .2s ease-out' : 'none'; fWrap.style.transform = `translate(${fz.tx}px,${fz.ty}px) scale(${fz.s})`; }
  function zoomAt(px, py, ns, anim) { ns = Math.max(1, Math.min(6, ns)); const cx = (px - fz.tx) / fz.s, cy = (py - fz.ty) / fz.s; fz.s = ns; fz.tx = px - cx * ns; fz.ty = py - cy * ns; apply(anim); }
  function fPage(dir) {
    if (!view || view.d.kind === 'image') return;
    const n = view.d.pages.length, np = view.page + dir; if (np < 1 || np > n) return;
    view.page = np; renderFull();
  }
  const ptrs = new Map(); let g0 = null, tapT = 0, lastTap = null;
  fStage.addEventListener('pointerdown', e => {
    fStage.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      g0 = { pinch: true, d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, s: fz.s, tx: fz.tx, ty: fz.ty };
    } else if (ptrs.size === 1) g0 = { x: e.clientX, y: e.clientY, tx: fz.tx, ty: fz.ty, t: Date.now(), moved: false };
  });
  fStage.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId) || !g0) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g0.pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const ns = Math.max(1, Math.min(6, g0.s * d / Math.max(1, g0.d)));
      const cx = (g0.mx - g0.tx) / g0.s, cy = (g0.my - g0.ty) / g0.s;
      fz.s = ns; fz.tx = mx - cx * ns; fz.ty = my - cy * ns; apply();
    } else if (!g0.pinch) {
      const dx = e.clientX - g0.x, dy = e.clientY - g0.y;
      if (Math.abs(dx) + Math.abs(dy) > 8) g0.moved = true;
      if (fz.s > 1.02) { fz.tx = g0.tx + dx; fz.ty = g0.ty + dy; apply(); }
      else fWrap.style.transform = `translate(${fz.tx + dx * 0.35}px,${fz.ty}px)`;   // при обычном размере страница чуть следует за пальцем
    }
  });
  function endPtr(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (!g0) return;
    if (g0.pinch) {
      if (ptrs.size === 1) { const [a] = [...ptrs.values()]; g0 = { x: a.x, y: a.y, tx: fz.tx, ty: fz.ty, t: Date.now(), moved: true }; }
      else if (!ptrs.size) { g0 = null; if (fz.s < 1.05) { fz.s = 1; apply(true); } }
      return;
    }
    if (ptrs.size) return;
    const dx = e.clientX - g0.x, dy = e.clientY - g0.y, dt = Date.now() - g0.t, gs = g0; g0 = null;
    if (!gs.moved && dt < 350) {
      // касание: два подряд — приблизить или вписать, одно — спрятать или показать панели
      const now = Date.now();
      if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
        clearTimeout(tapT); lastTap = null;
        if (fz.s > 1.05) { fz.s = 1; apply(true); } else zoomAt(e.clientX, e.clientY, 2.5, true);
      } else {
        lastTap = { t: now, x: e.clientX, y: e.clientY };
        tapT = setTimeout(() => { lastTap = null; $('#full').classList.toggle('bare'); }, 330);
      }
      return;
    }
    if (fz.s <= 1.02) {
      if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) fPage(dx < 0 ? 1 : -1);
      else apply(true);
    }
  }
  fStage.addEventListener('pointerup', endPtr); fStage.addEventListener('pointercancel', endPtr);
  fStage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, fz.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }, { passive: false });
  $('#fClose').addEventListener('click', back);
  $('#fPrev').addEventListener('click', () => fPage(-1)); $('#fNext').addEventListener('click', () => fPage(1));
  $('#fFit').addEventListener('click', () => { fz.s = 1; apply(true); });
  document.addEventListener('keydown', e => { if (top() !== 'full') return; if (e.key === 'ArrowRight') fPage(1); else if (e.key === 'ArrowLeft') fPage(-1); });
  window.addEventListener('resize', () => { if (top() === 'full') { clearTimeout(fz.rt); fz.rt = setTimeout(renderFull, 200); } });

  /* ---------- настройки ---------- */
  function openSettings() {
    push('setScreen'); $('#setScreen').scrollTop = 0;
    renderSetSections(); renderSetFolders();
    document.querySelectorAll('#engSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.eng === B.engine)));
    $('#setOcr').hidden = !B.hasOcr;
    $('#synText').value = B.synonyms;
    $('#setStore').textContent = `${docs.size} ${plural(docs.size, 'материал', 'материала', 'материалов')}`;
    B.storageInfo().then(s => { if (s && s.usage) $('#setStore').textContent += ` · занято ${Math.round(s.usage / 1048576)} МБ${s.quota ? ` из ${Math.round(s.quota / 1048576)}` : ''}`; });
  }
  function renderSetSections() {
    if (!isOpen('setScreen')) return;
    const cnt = new Map(); for (const d of docs.values()) if (d.section) cnt.set(d.section, (cnt.get(d.section) || 0) + 1);
    $('#setSections').innerHTML = sections.map(s => `<button type="button" data-s="${esc(s)}">${esc(s)}<span>${cnt.get(s) || 0}</span></button>`).join('');
  }
  function renderSetFolders() {
    const box = $('#setFolders'); if (!box) return;
    box.hidden = !B.native; if (!B.native || !isOpen('setScreen')) return;
    const fs = B.native.folders(), cnt = new Map(); for (const d of docs.values()) if (d.src && d.src.folder) cnt.set(d.src.folder, (cnt.get(d.src.folder) || 0) + 1);
    $('#setFolderList').innerHTML = fs.length ? fs.map(f => `<button type="button" data-f="${esc(f.uri)}">${esc(f.name)}<span>${cnt.get(f.uri) || 0}</span></button>`).join('') : '<p class="hint">Папок пока нет.</p>';
  }
  function folderSheet(uri) {
    const f = B.native.folders().find(x => x.uri === uri); if (!f) return;
    const mine = [...docs.values()].filter(d => d.src && d.src.folder === uri);
    openSheet(`<h3>Папка «${esc(f.name)}»</h3><p class="sub">${mine.length} ${plural(mine.length, 'материал', 'материала', 'материалов')} · файлы на телефоне</p><div class="acts">
      ${act('scan', IC.ocr, 'Обновить', 'новые файлы — в справочник, изменённые — перечитать')}
      ${act('off', IC.del, 'Отключить папку', 'её материалы уйдут из справочника, файлы на телефоне останутся', 'danger')}</div>`, sh => {
      sh.querySelector('.acts').addEventListener('click', async e => {
        const b = e.target.closest('[data-a]'); if (!b) return;
        if (b.dataset.a === 'scan') { back(); toast(`Обновляю «${f.name}»…`, ''); await rescanFolder(f); renderSetFolders(); }
        else if (b.dataset.a === 'off') {
          if (!b.classList.contains('arm')) { b.classList.add('arm'); b.querySelector('.t').firstChild.textContent = 'Точно отключить?'; return; }
          back(); for (const d of mine) await B.remove(d.id); B.native.forgetFolder(uri); renderSetFolders(); toast(`Папка «${f.name}» отключена.`, 'ok');
        }
      });
    });
  }
  $('#setFolderList').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) folderSheet(b.dataset.f); });
  $('#setAddFolder').addEventListener('click', () => pickFolder());
  $('#setSections').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) sectionSheet(b.dataset.s); });
  $('#setAddSection').addEventListener('click', () => newSectionSheet());
  $('#engSeg').addEventListener('click', e => { const b = e.target.closest('[data-eng]'); if (!b) return; B.setEngine(b.dataset.eng); document.querySelectorAll('#engSeg button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  $('#ocrAll').addEventListener('click', () => { const n = B.recognizeAll(); toast(n ? `В очереди распознавания: ${n} стр. и фото.` : 'Распознавать нечего — всё прочитано.', n ? 'ok' : ''); });
  $('#synSave').addEventListener('click', () => { B.setSynonyms($('#synText').value); toast('Словарь синонимов обновлён.', 'ok'); });
  $('#synReset').addEventListener('click', () => { $('#synText').value = B.DEFAULT_SYNONYMS; B.setSynonyms(B.DEFAULT_SYNONYMS); toast('Вернул стандартный словарь.', 'ok'); });
  $('#libExport').addEventListener('click', () => B.exportText());

  /* ---------- тема: тёмная (navy) или светлая — кнопка справа вверху ---------- */
  const THEME_KEY = 'toir-tema';
  function applyTheme(t, anim) {
    const light = t === 'light', root = document.documentElement;
    if (light) root.dataset.theme = 'light'; else delete root.dataset.theme;
    const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = light ? '#eef3f9' : '#07101b';
    $('#themeBtn').setAttribute('aria-label', light ? 'Тёмная тема' : 'Светлая тема');
    if (anim) toast(light ? 'Светлая тема' : 'Тёмная тема');
  }
  applyTheme(store.get(THEME_KEY, 'dark'));
  $('#themeBtn').addEventListener('click', () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; store.set(THEME_KEY, t); applyTheme(t, true); });

  /* ---------- клавиатура: шторка поднимается над ней (visualViewport) ---------- */
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const kb = () => { const h = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)); document.documentElement.style.setProperty('--kb', (h > 60 ? h : 0) + 'px'); };
    vv.addEventListener('resize', kb); vv.addEventListener('scroll', kb);
  }

  /* ---------- справка: как в Tag list — вкладки сверху, страницы листаются свайпом, точки внизу ---------- */
  const k = ic => `<span class="k">${ic}</span>`, li = (ic, t) => `<li>${k(ic)}<span>${t}</span></li>`;
  const SVG_A = (plus) => `<svg viewBox="0 0 24 24"><path d="M3 18.5 8 6l5 12.5M4.8 14h6.4"/><path d="M15.5 12h6${plus ? 'M18.5 9v6' : ''}"/></svg>`;
  const SVG_GEAR = $('#openSettings').innerHTML, SVG_THEME = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>';
  const HELP_PAGES = [
    ['Начало', `<p class="help-lead">Личный справочник: документы, фото, заметки и неисправности хранятся и ищутся на этом телефоне, без интернета.</p>
      <h4>Как работать — по шагам</h4><ol>
      <li><b>«+»</b> внизу — добавить файлы пачкой, папку, снимок, заметку или неисправность.</li>
      <li><b>Разделы</b> — вкладки под меню: «Давление», «Расход»… Удержите вкладку — переименовать, сдвинуть, удалить; «+» справа — новый раздел.</li>
      <li><b>Поиск</b> — вопрос своими словами: «как выставить ноль», «ошибка Е05». Откроется страница документа с подсветкой.</li>
      <li><b>«⋯»</b> у материала — открыть, искать в нём, раздел и прибор, переименовать, 3D-модель, удалить.</li></ol>
      <div class="help-ex"><small>Пример: смена на установке</small>Перепадчик выдаёт 21,75 мА → поиск «ток 21,75» → страница с аварийным сигналом → заметка «что сделали» к прибору.</div>`],
    ['Кнопки', `<h4>Меню под шапкой — слева направо</h4><ul>
      ${li(IC.cloud, '<b>Скачать по ссылке</b> — файл из интернета сразу в справочник: PDF, фото, текст, ссылка Яндекс Диска или Google Диска.')}
      ${li(IC.q, '<b>Поиск</b> — по всей библиотеке, с подсказками разделов и приборов.')}
      ${li(SVG_A(0), '<b>A− и A+</b> — мельче и крупнее: масштаб всего экрана, 90–130 %.')}
      ${li(IC.d3, '<b>3D</b> — готовые модели приборов и создание модели по документу.')}
      ${li(IC.send, '<b>Отправить</b> — сделанное в справочнике файлом на другой телефон или в приложение; там же «Принять файл».')}
      ${li(SVG_GEAR, '<b>Настройки</b> — разделы, папки, распознавание, словарь синонимов, выгрузка текста.')}</ul>
      <h4>Справа вверху</h4><ul>${li(SVG_THEME, '<b>Тема</b> — тёмная или светлая; выбор запоминается.')}</ul>
      <h4>Жесты</h4><p>Свайп назад или «Назад» телефона закрывает верхний экран. Страница документа на весь экран: щипок — масштаб, два касания — приблизить, свайп — соседняя страница.</p>`],
    ['Поиск', `<h4>Что найдётся</h4><p>PDF с текстом, TXT, заметки — по содержимому, с разделом и страницей. Сканы и фото — после распознавания на телефоне, до него — по названию.</p>
      <h4>Искать в одном документе</h4><p><b>«⋯» → «Искать в нём»</b> или лупа в просмотре документа: открывается строка поиска, сверху — документ, ниже — его содержание. Нажмите раздел — откроется его страница, или пишите вопрос.</p>
      <h4>Если не нашлось</h4><p>Спросите другими словами или добавьте синоним в словарь (Настройки): «вольтаж = напряжение = V».</p>`],
    ['3D', `<p class="help-lead">Модель прибора строится на телефоне без сети и без ИИ — по шаблону формы и числам из документа.</p>
      <h4>Виды приборов</h4><p>Датчик давления, тепловой расходомер, датчик разности давлений с сужающим устройством (диафрагма, стабилизирующая диафрагма или Annubar), ультразвуковой расходомер, вихревой расходомер, стационарный газоанализатор (ИК, термокаталитический, электрохимический, ФИД).</p>
      <h4>По любому документу</h4><p>«⋯» у документа → <b>«Создать 3D-принцип»</b>. Вид прибора узнаётся по тексту; если не узнан — выберите сами. Числа (диапазоны, пороги, токи, время установления, сообщения прибора) берутся из текста со страницами; чего нет — значение шаблона с пометкой <b>«не проверено»</b>. Размеры — шаблона, свои вводите во вкладке «Размеры».</p>
      <h4>Где</h4><p>Кнопка <b>3D</b> в меню — готовые модели и все документы. Ещё — «⋯» у документа и кнопка «3D-модель» в карточке прибора.</p>
      <h4>В модели</h4><p>Вращение пальцем, щипок — масштаб, <b>⛶</b> — на весь экран. Разнести, разрез, рентген, подписи; ползунок (перепад, скорость потока, концентрация) → ток и показания; неисправности на деталях; касание детали — найти её в справочнике. Во вкладке «Деталь» выберите узел из списка и нажмите «Крупно». В полном экране входной сигнал регулируется внизу.</p>
      <h4>Каталоги Rosemount</h4><p>Если найдена таблица 3051CD, выберите код диапазона по маркировке. ВПИ сенсора и минимальная шкала берутся из выбранной строки. НПИ и ВПИ настройки задайте отдельно. Схема обвязки условная. Сверяйте исполнение и редакцию документа.</p>
      <h4>Авторы библиотек</h4><p>3D и управление камерой — three.js r170 и OrbitControls, © 2010–2024 three.js authors (MIT, github.com/mrdoob/three.js). Чтение PDF — PDF.js, Mozilla Foundation (Apache 2.0). Распознавание сканов — Tesseract 5 (проект Tesseract OCR), PP-OCRv5 (PaddlePaddle) и ONNX Runtime (Microsoft).</p>`],
    ['Обмен', `<h4>Отправить</h4><p>Кнопка <b>Отправить</b> собирает файл <b>.toir.json</b>: заметки и неисправности, разделы, словарь, 3D-модели и, по желанию, текст документов и сами файлы. Дальше — меню телефона: другой телефон, Telegram, почта.</p>
      <h4>Принять</h4><p>Такой файл открывает только справочник: «Отправить» → «Принять файл», «+» → «Файлы» или «Открыть с помощью → ТОиР» в APK.</p>
      <h4>Ничего не стирается</h4><p>Новое добавляется. Если запись уже есть — остаётся более свежая правка. Разделы, словарь и модели дописываются.</p>`]
  ];
  const HELP_KEY = { main: 0, add: 0, buttons: 1, search: 2, '3d': 3, send: 4, link: 1 };
  const HELP_SEEN = 'toir-spravka';
  const helpSeen = () => { const v = store.get(HELP_SEEN, {}); return v && typeof v === 'object' ? v : {}; };
  function syncHow() { $('.how').classList.toggle('isNew', !helpSeen().main); }
  function openHelp(key) {
    const n = HELP_PAGES.length, page = HELP_KEY[key] || 0;
    $('#helpBody').innerHTML = `<div class="hp-tabs" role="tablist" style="--n:${n}"><span class="hp-thumb" aria-hidden="true"></span>${HELP_PAGES.map(([t], i) => `<button type="button" class="hp-tab" role="tab" data-p="${i}">${t}</button>`).join('')}</div>
      <div class="hp-pager">${HELP_PAGES.map(([, h], i) => `<section class="hp-page" aria-label="Страница ${i + 1} из ${n}">${h}</section>`).join('')}</div><div class="hp-dots" aria-hidden="true">${HELP_PAGES.map(() => '<i></i>').join('')}</div>`;
    push('help');
    const seen = helpSeen(); seen.main = 1; store.set(HELP_SEEN, seen); syncHow();
    const body = $('#helpBody'), pager = body.querySelector('.hp-pager'), pages = [...pager.children], tabs = [...body.querySelectorAll('.hp-tab')], dots = [...body.querySelectorAll('.hp-dots i')], tabsBox = body.querySelector('.hp-tabs');
    let cur = -1, anim = 0, settleT = 0;
    const W = () => Math.max(1, pager.clientWidth);
    const fitH = () => { const p = pages[Math.max(0, cur)]; if (p) pager.style.height = p.offsetHeight + 'px'; };
    const setPage = i => { if (i === cur) return; cur = i; tabs.forEach((t, j) => { t.classList.toggle('on', j === i); t.setAttribute('aria-selected', String(j === i)); }); dots.forEach((d, j) => d.classList.toggle('on', j === i)); fitH(); };
    // переход по вкладке анимируется вручную: плавная прокрутка вбок на iPhone обрывается на полпути
    const goTo = (i, smooth) => {
      cancelAnimationFrame(anim); const from = pager.scrollLeft, to = i * W(), d = to - from; setPage(i);
      if (!smooth || Math.abs(d) < 2) { pager.scrollLeft = to; return; }
      pager.style.scrollSnapType = 'none'; const t0 = performance.now();
      const step = now => { const q = Math.min(1, (now - t0) / 280), e = 1 - Math.pow(1 - q, 3); pager.scrollLeft = from + d * e; if (q < 1) anim = requestAnimationFrame(step); else { anim = 0; pager.style.scrollSnapType = ''; } };
      anim = requestAnimationFrame(step);
    };
    const settle = () => { if (anim) return; const i = Math.min(pages.length - 1, Math.max(0, Math.round(pager.scrollLeft / W()))); if (Math.abs(pager.scrollLeft - i * W()) > 1) goTo(i, true); else setPage(i); };
    pager.addEventListener('scroll', () => { const x = pager.scrollLeft / W(); tabsBox.style.setProperty('--hp', String(Math.min(pages.length - 1, Math.max(0, x)))); if (!anim) setPage(Math.round(x)); clearTimeout(settleT); settleT = setTimeout(settle, 140); }, { passive: true });
    tabs.forEach(t => t.addEventListener('click', () => { body.scrollTop = 0; goTo(+t.dataset.p, !reduce()); }));
    requestAnimationFrame(() => { goTo(page, false); tabsBox.style.setProperty('--hp', String(page)); fitH(); });
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-help]'); if (b) { e.preventDefault(); e.stopPropagation(); openHelp(b.dataset.help); } }, true);
  $('#helpClose').addEventListener('click', back); $('#helpBg').addEventListener('click', back);
  syncHow();

  /* ---------- скачать и добавить по ссылке ---------- */
  // ссылки облаков → прямая ссылка на файл: Яндекс Диск — через открытое API (отдаёт файл браузеру), Google Диск — uc?export=download
  async function directUrl(u) {
    if (/^https?:\/\/(disk\.yandex\.\w+|yadi\.sk)\//i.test(u)) {
      const r = await fetch('https://cloud-api.yandex.net/v1/disk/public/resources/download?public_key=' + encodeURIComponent(u));
      if (!r.ok) throw new Error('Яндекс Диск не отдал ссылку — файл должен быть доступен по ссылке');
      return (await r.json()).href;
    }
    const g = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{20,})/);
    if (g) return `https://drive.google.com/uc?export=download&id=${g[1]}`;
    return u;
  }
  const extOf = mime => /pdf/.test(mime) ? '.pdf' : /png/.test(mime) ? '.png' : /jpe?g/.test(mime) ? '.jpg' : /webp/.test(mime) ? '.webp' : /json/.test(mime) ? '.json' : /text/.test(mime) ? '.txt' : '';
  function nameFrom(u, cd, mime) {
    let n = '';
    const m = cd && cd.match(/filename\*=(?:UTF-8'')?([^;]+)|filename="?([^";]+)/i);
    if (m) { try { n = decodeURIComponent((m[1] || m[2]).trim()); } catch (e) { n = (m[1] || m[2]).trim(); } }
    if (!n) { try { const url = new URL(u); n = decodeURIComponent(url.searchParams.get('filename') || url.pathname.split('/').filter(Boolean).pop() || ''); } catch (e) {} }
    n = (n || 'Файл по ссылке').replace(/[\\/:*?"<>|]/g, '_');
    if (!/\.[a-z0-9]{2,5}$/i.test(n)) n += extOf(mime || '');
    return n;
  }
  function linkSheet() {
    openSheet(`<h3>Скачать по ссылке</h3><p class="sub">Файл скачивается и сразу ложится в справочник — дальше хранится и ищется без интернета. PDF, фото, TXT, ссылка Яндекс Диска или Google Диска, пакет .toir.json.</p>
      <div class="urlrow"><input id="shUrl" type="url" inputmode="url" enterkeyhint="go" placeholder="https://…" aria-label="Ссылка на файл"><button type="button" id="shPaste" aria-label="Вставить из буфера">${IC.link}</button></div>
      <p class="fhint" id="shUrlNote">${B.native ? 'В приложении файл скачивается напрямую.' : 'Не каждый сайт отдаёт файл приложению в браузере — тогда предложу открыть ссылку и добавить скачанный файл кнопкой «+».'}</p>
      <div class="foot"><button type="button" data-a="no">Отмена</button><button type="button" class="primary" data-a="ok">Скачать</button></div>`, sh => {
      const inp = sh.querySelector('#shUrl'); inp.focus();
      const paste = sh.querySelector('#shPaste');
      if (!(navigator.clipboard && navigator.clipboard.readText)) paste.hidden = true;
      paste.onclick = async () => { try { inp.value = (await navigator.clipboard.readText()).trim(); inp.focus(); } catch (e) { toast('Буфер обмена недоступен — вставьте ссылку долгим нажатием.', 'warn'); } };
      const go = () => { const u = inp.value.trim(); if (!/^https?:\/\/\S+$/i.test(u)) { inp.focus(); toast('Нужна ссылка, начинается с https://', 'warn'); return; } back(); downloadUrl(u); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      sh.querySelector('.foot').addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (!a) return; if (a.dataset.a === 'ok') go(); else back(); });
    }, { help: 'link' });
  }
  async function downloadUrl(u) {
    if (!navigator.onLine) { toast('Нет интернета — скачать по ссылке не получится.', 'warn'); return; }
    toast('Скачиваю…');
    let file = null;
    try {
      const url = await directUrl(u);
      if (B.native && B.native.download) {
        const r = await B.native.download(url);
        if (r && r.uri) { const buf = await B.native.readUri(r.uri); file = new File([buf], nameFrom(url, '', r.mime).replace(/^Файл по ссылке/, r.name || 'Файл по ссылке'), { type: (r.mime || '').split(';')[0] }); }
        else if (r && r.error) throw new Error(r.error);
      }
      if (!file) {
        const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
        if (!res.ok) throw new Error('сервер ответил ' + res.status);
        const blob = await res.blob(), mime = (res.headers.get('content-type') || blob.type || '').split(';')[0];
        if (/text\/html/.test(mime)) throw new Error('по ссылке страница сайта, а не файл');
        file = new File([blob], nameFrom(res.url || url, res.headers.get('content-disposition'), mime), { type: mime });
      }
    } catch (e) {
      const cors = e instanceof TypeError;
      toast(cors ? 'Сайт не отдаёт файл приложению напрямую. Откройте ссылку, скачайте файл и добавьте его кнопкой «+».' : `Не скачалось: ${e.message || e}.`, 'err', { label: 'Открыть ссылку', fn: () => window.open(u, '_blank', 'noopener') });
      return;
    }
    if (/\.json$/i.test(file.name) || /json/.test(file.type)) { const ok = await importPackFile(file, true); if (ok) return; }
    placeSheet({ files: [file], section: realSection(ui.section), device: '', title: 'Куда положить', sub: `Скачано: ${file.name} · ${Math.max(1, Math.round(file.size / 1024))} КБ. Раздел можно определить по тексту и поменять потом.` });
  }
  $('#openLink').addEventListener('click', linkSheet);

  /* ---------- 3D-модели: готовые и по документам ---------- */
  function models3d() { return [...M3.BUILTIN, ...M3.store.list()]; }
  const go3d = m => { location.href = m.builtin ? `3d.html?pribor=${encodeURIComponent(m.id)}` : `3d.html?model=${encodeURIComponent(m.id)}`; };
  // модель, собранная прежней версией разбора документа, пересобирается (тот же id, введённые размеры остаются);
  // картинок из документа ещё нет — берутся. Потом открывается 3D.
  async function open3dModel(m) {
    if (!m.builtin && m.docId && docs.get(m.docId)) {
      const d = docs.get(m.docId), n = M3.upgrade(m, d);
      if (n) {
        if (!M3.store.add(n)) { toast('Не удалось сохранить обновление модели.', 'err'); return; }
        try { localStorage.removeItem('toir-3d-pics-' + m.id); } catch (e) {}
        m = n; toast('Модель обновлена по документу: конструкция и подписи деталей.', 'ok'); }
      await pictures3d(m, d);
    }
    go3d(m);
  }
  // по документу: модель уже есть — открыть, нет — создать и открыть; вид не узнан — выбрать вручную
  function open3dFor(a) {
    if (!a) { toast('Для заметок 3D-модели нет.', 'warn'); return; }
    const have = M3.store.byDoc(a.doc.id);
    if (have) { open3dModel(have); return; }
    if (!a.ok) { pickKind3d(a.doc); return; }
    if (a.found.cdRanges) { chooseRange(a); return; }
    make3d(a);
  }
  function chooseRange(a, old) {
    const dp = M3.analyze(a.doc, 'pdt-koplanarnyj');
    const rows = dp.found.cdRanges;
    openSheet(`<h3>Исполнение 3051CD</h3><p class="sub">${esc(a.doc.name)} · ${esc(rows[0].src.split(',')[0])}. Укажите код по маркировке прибора. Обвязка и настройка 0…ВПИ условные.</p>
      <label class="lbl" for="cdRange">Код · ВПИ · минимальная шкала</label>
      <select id="cdRange" style="width:100%;min-height:44px;background:var(--deep);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:8px;font-size:16px">
        <option value="">Выберите диапазон</option>
        ${rows.map(r => `<option value="${r.code}">${r.code} · ${r.max} ${r.unit} · мин. ${r.min} ${r.unit}</option>`).join('')}
      </select>
      <div class="foot"><button type="button" data-other>Другой вид</button><button type="button" data-build class="primary" disabled>Создать 3D</button></div>`, sh => {
      const field = sh.querySelector('#cdRange'), build = sh.querySelector('[data-build]');
      field.onchange = () => { build.disabled = !field.value; };
      build.onclick = () => { build.disabled = true; make3d(dp, old, field.value); };
      sh.querySelector('[data-other]').onclick = () => pickKind3d(a.doc);
    });
  }
  async function make3d(a, old, code) {
    const m = M3.buildModel(a, code);
    if (old && old.template === m.template) m.id = old.id;
    if (!M3.store.add(m)) { const build = $('#sheet [data-build]'); if (build) build.disabled = false; toast('Сохранить модель не получилось — хранилище переполнено.', 'err'); return; }
    if (old && m.id !== old.id) M3.store.remove(old.id);
    await pictures3d(m, a.doc);
    go3d(m);
  }
  // картинки устройства из документа (рисунок с подписями деталей, внешний вид) — рядом с моделью, на вкладке «Деталь»;
  // цвет корпуса — по фото, если в модели его ещё нет. Чертёж с размерами имеет приоритет при параллельном OCR.
  async function pictures3d(m, d) {
    const KEYP = 'toir-3d-pics-' + m.id;
    if (!B.docPictures || !m.picPages?.length) return;
    try { if (JSON.parse(localStorage.getItem(KEYP) || '[]')?.length) return; } catch (e) { /* повторить */ }
    toast('Беру рисунки устройства из документа…');
    const drawing = m.picPages.find(p => /3051C Coplanar Flange Dimensional Drawing/i.test(d.pages?.[p - 1] || ''));
    // Тяжёлый PDF и фоновый OCR делят вычислительные ресурсы. Если нужный
    // чертёж найден, открываем его первым, без ожидания отрисовки обложки.
    let pics = [], timeout;
    try {
      pics = await Promise.race([
        B.docPictures(d, drawing ? [drawing] : m.picPages, 3),
        new Promise(resolve => { timeout = setTimeout(() => resolve([]), drawing ? 20000 : 8000); })
      ]);
    } catch (e) { pics = []; }
    finally { clearTimeout(timeout); }
    // Не кэшировать таймаут. Следующее открытие повторит попытку.
    if (!pics.length || !M3.store.get(m.id)) return;
    const legendPages = new Set((m.docParts || []).filter(x => x.n || x.f).map(x => x.p));
    pics.forEach(x => { x.cap = x.p === drawing ? 'Габаритный чертёж 3051C' : legendPages.has(x.p) ? 'Устройство (рисунок с подписями деталей)' : x.p === 1 ? 'Обложка документа' : 'Внешний вид'; });
    const col = pics.find(x => x.color);
    const tpl = M3.tplById(m.template);
    if (col && !m.values.color && tpl) { m.values.color = { v: col.color.i, src: `по фото в документе, с. ${col.p} — преобладающий цвет; проверьте` }; M3.store.add(m); }
    for (let n = pics.length; n > 0; n--) {   // не влезает в хранилище — меньше картинок
      try { localStorage.setItem(KEYP, JSON.stringify(pics.slice(0, n).map(({ p, src, cap }) => ({ p, src, cap })))); break; } catch (e) {}
    }
  }
  // выбор вида прибора: шаблоны формы. Модель того же документа другого вида заменяется.
  function pickKind3d(d) {
    const a = M3.analyze(d), have = M3.store.byDoc(d.id), cur = have ? have.template : a && a.ok ? a.template : '';
    openSheet(`<h3>Вид прибора для 3D</h3><p class="sub">«${esc(d.name)}» — ${a && a.ok ? `по тексту похоже на «${esc(a.kind.toLowerCase())}»` : esc(a ? a.why : '')}. Модель строится по шаблону формы, числа — из документа со страницами, чего в нём нет — «не проверено».</p>
      <div class="m3">${M3.TEMPLATES.map(t => `<div class="item" role="button" tabindex="0" data-tpl="${esc(t.id)}"><span class="badge d3">${IC.d3}</span><span class="tx"><b>${esc(t.kind)}</b><span class="m">${esc(KIND3D[t.id] || '')}${t.id === cur ? ' · сейчас' : ''}</span></span>${IC.chev}</div>`).join('')}</div>
      <p class="fhint" style="margin-top:10px">Нет нужного вида — шаблоны формы добавляются в js/model3d/shablony.</p>`, sh => {
      sh.addEventListener('click', e => {
        const r = e.target.closest('[data-tpl]'); if (!r) return;
        const id = r.dataset.tpl, old = M3.store.byDoc(d.id);
        if (old && old.template === id && !(id === 'pdt-koplanarnyj' && a.found?.cdRanges)) { closeThen(() => open3dModel(old)); return; }
        const b = M3.analyze(d, id); if (!b || !b.ok) { toast('Не получилось построить модель.', 'err'); return; }
        if (id === 'pdt-koplanarnyj' && b.found.cdRanges) { chooseRange(b, old); return; }
        closeThen(() => make3d(b, old));
      });
    });
  }
  const KIND3D = {
    'pdt-koplanarnyj': 'перепад → ток 4–20 мА; сужающее устройство: диафрагма, стабилизирующая, Annubar',
    'datchik-davleniya': 'давление → мембрана → ток 4–20 мА; штуцер, сенсорный блок, корпус электроники',
    'rashodomer-uz': 'лучи между датчиками, разность времени по потоку и против',
    'rashodomer-vihr': 'тело обтекания, вихревая дорожка, частота → расход',
    'rashodomer-termo': 'нагреваемый термометр в потоке газа: мощность нагрева → массовый расход',
    'gazoanalizator': 'диффузия газа к сенсору: ИК, термокаталитический, электрохимический, ФИД',
    'termopreobrazovatel': 'гильза в потоке, ТС (сопротивление) или термопара (ЭДС) → преобразователь 4–20 мА',
    'klapan-pozicioner': 'ток 4–20 мА → позиционер → давление в МИМ → ход штока → расход',
    'manometr': 'давление разгибает трубку Бурдона (или растягивает сильфон) → сектор и трибка → стрелка на 270°'
  };
  function analyzeAll() {
    const ok = [], none = [];
    for (const d of docs.values()) { if (d.kind === 'note') continue; const a = M3.analyze(d); if (!a) continue; (a.ok ? ok : none).push(a); }
    return { ok, none };
  }
  function sheet3d() {
    if (!M3) { toast('Модуль 3D не загрузился.', 'err'); return; }
    const ms = models3d(), an = analyzeAll();
    const row = m => `<div class="item" role="button" tabindex="0" data-m="${esc(m.id)}"><span class="badge d3">${IC.d3}</span><span class="tx"><b>${esc(m.name)}</b><span class="m">${m.builtin ? `${esc(m.kind)} · встроенная` : `${esc((M3.tplById(m.template) || {}).short || '')} · по документу «${esc(m.doc)}»`}</span></span>${m.builtin ? IC.chev : `<button type="button" class="more" data-mdel="${esc(m.id)}" aria-label="Удалить модель ${esc(m.name)}">${IC.del}</button>`}</div>`;
    const cand = a => { const have = M3.store.byDoc(a.doc.id), f = M3.summary(a); return `<div class="cand"><b>${esc(a.doc.name)}</b><div class="why">${a.found.cdRanges ? 'Каталог с несколькими исполнениями' : esc(a.kind)}${f.length ? ' · из документа: ' + f.map(x => `<span class="pill ok">${esc(x)}</span>`).join('') : ' · чисел в тексте не нашлось — значения шаблона «не проверено»'}</div><div class="row"><button type="button" class="${have ? '' : 'primary'}" data-mk="${esc(a.doc.id)}">${IC.d3}${have ? 'Открыть модель' : a.found.cdRanges ? 'Выбрать 3051CD' : 'Создать 3D-принцип'}</button><button type="button" data-kind="${esc(a.doc.id)}">Другой вид</button></div></div>`; };
    const noneRow = a => `<div class="cand no"><b>${esc(a.doc.name)}</b><div class="why">${esc(a.why)}</div><div class="row"><button type="button" data-kind="${esc(a.doc.id)}">${IC.d3}${M3.store.byDoc(a.doc.id) ? 'Вид модели' : 'Выбрать вид'}</button>${M3.store.byDoc(a.doc.id) ? `<button type="button" data-mk="${esc(a.doc.id)}">Открыть модель</button>` : ''}</div></div>`;
    openSheet(`<h3>3D-модели</h3><p class="sub">Модель строится на телефоне без сети — по шаблону формы и числам из документа. Чего нет в документе, помечено «не проверено».</p>
      <p class="cap" style="margin:6px 2px">Готовые</p><div class="m3">${ms.map(row).join('')}</div>
      <p class="cap" style="margin:14px 2px 6px">Создать по документу</p>
      ${an.ok.length ? an.ok.map(cand).join('') : `<div class="nothing">${docs.size ? 'Вид прибора по тексту не узнан ни у одного документа — выберите его вручную ниже.' : 'Библиотека пуста — добавьте паспорт или руководство прибора кнопкой «+».'}</div>`}
      ${an.none.length ? `<details class="more" style="margin-top:10px"${an.ok.length ? '' : ' open'}><summary><span><small>Вид не узнан · ${an.none.length}</small>Выбрать вид прибора вручную</span></summary>${an.none.map(noneRow).join('')}</details>` : ''}
      <p class="fhint" style="margin-top:10px">Виды: ${M3.TEMPLATES.map(t => esc(t.kind.toLowerCase())).join('; ')}.</p>`, sh => {
      sh.addEventListener('click', e => {
        const del = e.target.closest('[data-mdel]');
        if (del) {
          e.stopPropagation();
          if (!del.classList.contains('arm')) { del.classList.add('arm', 'danger'); del.setAttribute('aria-label', 'Точно удалить?'); toast('Нажмите ещё раз — модель удалится (документ останется).', 'warn'); return; }
          M3.store.remove(del.dataset.mdel); toast('Модель удалена.', 'ok'); sheet3d(); return;
        }
        const kd = e.target.closest('[data-kind]'); if (kd) { const d = docs.get(kd.dataset.kind); if (d) pickKind3d(d); return; }
        const mk = e.target.closest('[data-mk]'); if (mk) { open3dFor(M3.analyze(docs.get(mk.dataset.mk))); return; }
        const r = e.target.closest('[data-m]'); if (r) { const m = models3d().find(x => x.id === r.dataset.m); if (m) open3dModel(m); }
      });
    }, { help: '3d' });
  }
  $('#open3d').addEventListener('click', sheet3d);

  /* ---------- отправить и принять: пакет .toir.json, слияние без стирания ---------- */
  const PACK = 'toir-obmen';
  const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
  function mb(n) { return n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`; }
  function sendSheet() {
    const all = [...docs.values()], notes = all.filter(d => d.kind === 'note').length, dcs = all.length - notes, mods = M3 ? M3.store.list().length : 0;
    const fileBytes = all.filter(d => d.kind !== 'note' && !d.src).reduce((s, d) => s + (d.size || 0), 0);
    openSheet(`<h3>Отправить и принять</h3><p class="sub">Сделанное в справочнике — одним файлом <b>.toir.json</b>. Открывает его только справочник; при приёме ничего не стирается — новое добавляется к тому, что уже есть.</p>
      <div class="acts" style="gap:6px">
        <label class="chk"><input type="checkbox" checked disabled><span>Заметки и неисправности · ${notes}<small>а также разделы, словарь синонимов${mods ? `, 3D-модели · ${mods}` : ''}</small></span></label>
        <label class="chk"><input type="checkbox" id="pkDocs" ${dcs ? 'checked' : 'disabled'}><span>Документы: текст для поиска · ${dcs}<small>названия, разделы, приборы, распознанный текст — на другом телефоне они найдутся поиском</small></span></label>
        <label class="chk"><input type="checkbox" id="pkFiles" ${dcs ? '' : 'disabled'}><span>Сами файлы документов<small>${fileBytes ? `около ${mb(fileBytes * 1.37)}${fileBytes > 5e6 ? ' — файл получится большим' : ''}` : 'файлы с телефона (APK) добавятся, если доступны'}</small></span></label>
      </div>
      <div class="acts grid" style="margin-top:12px">
        ${act('send', IC.send, 'Отправить', 'на телефон, в приложение', 'primary wide')}
        ${act('save', IC.save, 'Сохранить файл', 'в загрузки')}${act('take', IC.inbox, 'Принять файл', '.toir.json')}
      </div>`, sh => {
      sh.querySelector('.acts.grid').addEventListener('click', async e => {
        const b = e.target.closest('[data-a]'); if (!b) return;
        const a = b.dataset.a;
        if (a === 'take') { $('#pack').click(); back(); return; }
        const opt = { docs: sh.querySelector('#pkDocs').checked, files: sh.querySelector('#pkFiles').checked };
        b.disabled = true;
        try { await exportPack(a, opt); } finally { b.disabled = false; }
      });
      sh.querySelector('#pkFiles').addEventListener('change', e => { if (e.target.checked) sh.querySelector('#pkDocs').checked = true; });
      sh.querySelector('#pkDocs').addEventListener('change', e => { if (!e.target.checked) sh.querySelector('#pkFiles').checked = false; });
    }, { help: 'send' });
  }
  async function buildPack(opt) {
    const b = await B.bundleDocs(opt), sizes = {};
    if (M3) for (const m of [...M3.BUILTIN, ...M3.store.list()]) { const v = store.get('toir-3d-' + m.id, null); if (v) sizes[m.id] = v; }
    return { app: 'toir-spravochnik', kind: PACK, version: 1, exported: new Date().toISOString(), sections, synonyms: b.synonyms, models3d: M3 ? M3.store.list() : [], sizes3d: sizes, docs: b.docs };
  }
  async function exportPack(how, opt) {
    toast('Собираю файл…');
    const data = await buildPack(opt), text = JSON.stringify(data), name = `toir-${stamp()}.toir.json`;   // латиницей: кириллицу в имени загрузки браузеры заменяют на «download»
    const what = `${data.docs.length} ${plural(data.docs.length, 'запись', 'записи', 'записей')}, ${mb(text.length)}`;
    if (how === 'send') {
      if (B.native) { const r = await B.native.share(name, text); if (r === true) { back(); return; } if (r === false) { toast('Отправить не получилось.', 'err'); return; } }
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'ТОиР-справочник', text: `Пакет справочника: ${what}. Открыть — в ТОиР-справочнике: «Отправить» → «Принять файл».` }); back(); return; }
        catch (e) { if (e && e.name === 'AbortError') return; }
      }
      toast('Меню отправки здесь недоступно — сохраняю файл, отправьте его из загрузок.', 'warn');
    }
    const ok = await B.saveFile(name, text, 'application/json');
    if (ok) { back(); toast(`Файл ${name} сохранён: ${what}.`, 'ok'); } else toast('Сохранение отменено.', 'warn');
  }
  // принять пакет: проверка, что это файл справочника, и слияние
  async function importPackText(text, quiet) {
    let data; try { data = JSON.parse(text); } catch (e) { if (!quiet) toast('Это не файл справочника: не читается как JSON.', 'err'); return false; }
    if (!data || data.app !== 'toir-spravochnik' || data.kind !== PACK) {
      if (!quiet) toast(data && data.kind === 'biblioteka' ? 'Это выгрузка текста для проверки поиска, а не пакет обмена.' : 'Это не файл справочника (.toir.json).', 'err');
      return false;
    }
    const st = await B.mergeDocs(data.docs || []);
    let secN = 0; for (const x of data.sections || []) if (typeof x === 'string' && x.trim() && !sections.includes(x)) { sections.push(x); secN++; }
    if (secN) saveSections();
    const synN = B.mergeSynonyms(data.synonyms);
    let modN = 0;
    if (M3) for (const m of data.models3d || []) if (m && m.id && m.template && !M3.store.get(m.id)) { M3.store.add(m); modN++; }
    for (const [id, v] of Object.entries(data.sizes3d || {})) if (store.get('toir-3d-' + id, null) === null) store.set('toir-3d-' + id, v);
    syncSections(); renderHome();
    const parts = [st.added && `новых ${st.added}`, st.updated && `обновлено ${st.updated}`, st.same && `уже были ${st.same}`, st.files && `файлов ${st.files}`, secN && `разделов ${secN}`, synN && `синонимов ${synN}`, modN && `3D-моделей ${modN}`].filter(Boolean);
    toast(`Принято${data.exported ? ` (файл от ${day(Date.parse(data.exported))})` : ''}: ${parts.join(', ') || 'ничего нового'}. Своё не стёрто.`, 'ok');
    return true;
  }
  async function importPackFile(f, quiet) { try { return await importPackText(await f.text(), quiet); } catch (e) { toast('Файл не прочитался.', 'err'); return false; } }
  $('#pack').addEventListener('change', async e => { const l = pick(e); for (const f of l) await importPackFile(f); });
  $('#openSend').addEventListener('click', sendSheet);
  // APK: файл из другого приложения («Открыть с помощью → ТОиР»)
  async function takeIncoming() {
    if (!B.native) return;
    const u = B.native.incoming(); if (!u) return;
    try { const buf = await B.native.readUri(u); await importPackText(new TextDecoder().decode(buf)); }
    catch (e) { toast('Файл из другого приложения не прочитался.', 'err'); }
  }
  B.on('incoming', takeIncoming);

  /* ---------- изменения библиотеки ---------- */
  B.on('change', () => {
    heads = null;
    renderHome();
    if (isOpen('devScreen')) renderDevice();
    if (isOpen('noteScreen')) renderNote();
    if (view && !docs.has(view.d.id) && top() === 'viewer') back();
    if (top() === 'searchScreen' && sugOn) suggest();
  });

  /* ---------- вход по ссылке: index.html?q=вопрос&pribor=прибор (из 3D-стенда, 3d.html) ---------- */
  function openFromLink() {
    const qs = new URLSearchParams(location.search), q0 = (qs.get('q') || '').trim();
    if (!q0) return;
    history.replaceState(null, '', location.pathname);
    const want = (qs.get('pribor') || '').trim();
    // прибор в библиотеке может называться иначе («Розмаунт 3051», «3051CD»): сначала точное имя, потом по номеру модели
    let dev = want && docsOfDevice(want).length ? want : '';
    const num = (want.match(/\d{3,}/) || [])[0];
    if (!dev && num) {
      const cnt = new Map();
      for (const d of docs.values()) if (d.device && devKey(d.device).includes(num)) cnt.set(d.device, (cnt.get(d.device) || 0) + 1);
      dev = [...cnt].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || '';
    }
    openSearch(dev ? { type: 'device', name: dev } : null);
    $('#q').value = dev || !want ? q0 : want + ' ' + q0; $('#qClear').hidden = false;
    submit();
  }

  /* ---------- запуск ---------- */
  renderHome();
  (async () => {
    const r = await B.init();
    syncSections(); renderHome();
    openFromLink();
    takeIncoming();
    if (r.synAdded) toast(`В ваш словарь синонимов добавлены новые строки из стандартного: ${r.synAdded}.`, 'ok');
    if (!B.hasPdf) toast('Модуль чтения PDF не загрузился. Откройте приложение один раз при интернете — дальше работает без сети.', 'warn');
    // в APK всё уже внутри приложения — service worker не нужен
    if ('serviceWorker' in navigator && location.protocol !== 'file:' && !B.native) navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
})();
