/* 3D-стенд (3d.html): прибор из js/model3d/pribory/<id>.json по шаблону из js/model3d/shablony/<шаблон>.json;
 * 3d.html?model=<id> — модель, созданная в справочнике по документу (localStorage «toir-3d-modeli», js/model3d/analiz.js).
 * Кнопка ⛶ — модель на весь экран (Fullscreen API, а где его нет, как на iPhone, — на весь экран окна); «Назад» выходит.
 * Вкладки: работа (сигнал и настройка), неисправности, размеры (спросить недостающее), деталь (поиск в справочнике).
 * Введённые размеры хранятся на телефоне: localStorage «toir-3d-<id прибора>».
 * С 16.12: у шаблона поле sim — dp (датчик разности давлений, js/model3d/signal.js), uz, vihr, gaz (js/model3d/sim/);
 * termop — термопреобразователь (js/model3d/sim/termopreobrazovatel.js, своя панель «Работа»);
 * с 18.12 — manometr (показывающий манометр, js/model3d/sim/manometr.js: тот же интерфейс createWork);
 * параметр с choice — выбор варианта (первичный элемент, вид сенсора), неисправность с when — только для своего варианта. */
import { createViewer } from './viewer.js';
import { loadLib, partsMeta } from './detali.js';
import { createSim, defaults, checkRange, fmt } from './signal.js';
import { qFromDp } from './sim/raschet.js';

const $ = s => document.querySelector(s);
const num = v => String(v).trim() ? Number(String(v).replace(',', '.')) : NaN;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const qs = new URLSearchParams(location.search), userId = qs.get('model'), devId = qs.get('pribor') || 'rosemount-3051cd';
function userModel(id) { try { return (JSON.parse(localStorage.getItem('toir-3d-modeli') || '[]') || []).find(m => m.id === id) || null; } catch (e) { return null; } }

let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500); }

(async () => {
  let dev, tpl, lib = {};
  try {
    if (!userId && !/^[a-z0-9-]+$/.test(devId)) throw new Error('нет прибора');
    dev = userId ? userModel(userId) : await (await fetch(`js/model3d/pribory/${devId}.json`)).json();
    if (!dev || !/^[a-z0-9-]+$/.test(dev.template)) throw new Error('нет модели');
    tpl = await (await fetch(`js/model3d/shablony/${dev.template}.json`)).json();
    // шаблон из деталей библиотеки (detali/): описания и генераторы грузятся до сборки
    lib = tpl.assembly ? await loadLib(tpl) : {};
  } catch (e) {
    console.error(e);
    $('#sub').textContent = 'Не удалось открыть описание прибора.';
    $('#sceneError').hidden = false;
    $('#sceneError').textContent = 'Вернитесь в справочник и откройте модель из списка 3D на этом устройстве.';
    $('.vtools').hidden = $('.tabs3').hidden = $('.pane').hidden = $('#readout').hidden = true;
    return;
  }
  // index.html входит в оболочку PWA и APK. HEAD не обслуживается офлайн.
  $('#ttl').textContent = dev.name;
  $('#sub').textContent = `${dev.isa.split(' ')[0]} · шаблон «${tpl.name.split(',')[0].toLowerCase()}» · ${dev.user ? 'по документу' : 'проба'}`;
  document.title = `${dev.name} — 3D`;

  /* ---------- размеры: шаблон ← документ ← пользователь ---------- */
  const KEY = 'toir-3d-' + dev.id;
  let mine = {}; try { mine = JSON.parse(localStorage.getItem(KEY) || '{}').values || {}; } catch (e) {}
  const saveMine = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ values: mine })); }
    catch (e) { toast('Хранилище недоступно. Изменения действуют до закрытия страницы.'); }
  };
  const valueOf = p => mine[p.id] ?? dev.values[p.id]?.v ?? p.def;
  const statusOf = p => mine[p.id] !== undefined ? ['me', 'введено вами'] : dev.values[p.id] ? ['doc', 'из документа, ' + dev.values[p.id].src] : ['nv', p.text || p.choice ? 'не проверено · в документе не найдено' : 'не проверено · размер шаблона'];
  const allValues = () => Object.fromEntries(tpl.params.map(p => [p.id, valueOf(p)]));
  let vals = allValues();
  const numVals = () => Object.fromEntries(Object.entries(vals).filter(([, v]) => typeof v === 'number' || /^-?[\d.]+$/.test(String(v))).map(([k, v]) => [k, Number(v)]));
  const holds = expr => { if (!expr) return true; try { const nv = numVals(); return !!new Function(...Object.keys(nv), `return (${expr});`)(...Object.values(nv)); } catch (e) { return true; } };
  const generic = !!tpl.sim && tpl.sim !== 'dp';

  // детали по рисункам документа: строка подписи к рисунку («1 Крышка клеммного отсека») → деталь шаблона по её docKey.
  // Название детали на модели и в подписи — как в документе, со страницей и номером позиции.
  const legend = (() => {
    const names = {}, rows = [], keys = [];
    for (const p of partsMeta(tpl, lib)) if (p.docKey) { const pick = p.group || p.id; if (!keys.find(k => k.pick === pick)) { try { keys.push({ pick, re: new RegExp(p.docKey, 'iu') }); } catch (e) {} } }
    const short = t => { t = t.replace(/\s+/g, ' ').replace(/[\s.;:,–—-]+$/, '').trim(); t = t.length > 60 ? t.slice(0, 58).replace(/\s+\S*$/, '') + '…' : t; return t.charAt(0).toUpperCase() + t.slice(1); };
    for (const it of dev.docParts || []) {
      const k = keys.find(k => k.re.test(it.t)), row = Object.assign({}, it, { pick: k ? k.pick : null });
      rows.push(row);
      if (k && !names[k.pick] && (it.n || it.t.length <= 40)) names[k.pick] = { name: short(it.t), src: `с. ${it.p}${it.n ? ', поз. ' + it.n : ''}` };
    }
    return { names, rows };
  })();
  let pics = []; try { pics = JSON.parse(localStorage.getItem('toir-3d-pics-' + dev.id) || '[]') || []; } catch (e) {}
  let viewer;
  const notice = message => {
    $('#sceneError').textContent = message;
    $('#sceneError').hidden = !message;
  };
  try { viewer = createViewer({ canvas: $('#cv'), labels: $('#labels') }); }
  catch (error) {
    console.error(error);
    notice('Не удалось запустить 3D. Для просмотра нужен WebGL 2. Проверьте поддержку графики в браузере.');
    $('.vtools').hidden = $('.tabs3').hidden = $('.pane').hidden = $('#readout').hidden = true;
    return;
  }
  $('#cv').addEventListener('webglcontextlost', () => notice('Графика временно недоступна. Ожидание восстановления…'));
  $('#cv').addEventListener('webglcontextrestored', () => notice(''));
  const rebuild = () => { viewer.build(tpl, vals, { names: legend.names, lib }); if (prin && prin.on) showStep(); };
  let prin = null;
  rebuild();
  window.toir3d = viewer;   // для проверки в Playwright: toir3d.triangles

  /* ---------- принцип работы (17.12): шаги шаблона tpl.principle — камера наезжает на детали шага, остальное почти
   * прозрачно, на модели метки (P₁, P₂, сжатое сечение…), сверху подпись «что происходит» и живые числа расчёта.
   * Кнопка и подпись создаются здесь (в 3d.html не нужны); стиль — переменные css/app.css. ---------- */
  const stageBox = $('#stage');
  // оформление — классы prin-btn, prin-cap (3d.html); здесь только разметка
  const pBtn = document.createElement('button');
  pBtn.type = 'button'; pBtn.className = 'prin-btn'; pBtn.setAttribute('aria-label', 'Принцип работы по шагам');
  pBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>Принцип работы';
  const cap = document.createElement('div');
  cap.className = 'prin-cap'; cap.hidden = true; cap.setAttribute('role', 'status');
  cap.innerHTML = `<div class="ph"><b class="pt"></b><span class="pn"></span>
    <button type="button" class="inspect" hidden>Крупно</button><button type="button" class="pp" aria-label="Предыдущий шаг">‹</button><button type="button" class="px" aria-label="Следующий шаг">›</button><button type="button" class="pc" aria-label="Закрыть">✕</button></div>
    <div class="pbody"><p class="ptx"></p><div class="pnv"></div></div><div class="plv"></div>`;
  stageBox.appendChild(pBtn); stageBox.appendChild(cap);
  const q = sel => cap.querySelector(sel);
  prin = { on: false, i: 0, live: '', part: null, short: false };
  const prinSteps = () => (tpl.principle || []).filter(x => holds(x.when));
  if (!prinSteps().length) pBtn.hidden = true;
  function capTop() { const tb = document.querySelector('.vtools'); cap.style.top = (tb ? tb.offsetTop + tb.offsetHeight + 6 : 52) + 'px'; }
  function showStep() {
    const steps = prinSteps(); if (!steps.length) { setPrin(false); return; }
    prin.i = Math.max(0, Math.min(steps.length - 1, prin.i));
    const st0 = steps[prin.i];
    q('.inspect').hidden = true;
    q('.pt').textContent = st0.t; q('.pn').textContent = `${prin.i + 1}/${steps.length}`;
    q('.ptx').textContent = st0.x; q('.pnv').textContent = st0.nv || ''; q('.pnv').hidden = !st0.nv;
    q('.pp').disabled = prin.i === 0; q('.px').disabled = prin.i === steps.length - 1;
    q('.pp').hidden = q('.px').hidden = q('.pn').hidden = false; q('.pbody').hidden = prin.short;
    viewer.setPrinciple(st0);
    // График присутствует лишь на отдельных шагах. Пересчитать нижнее поле после отрисовки.
    fitInset(); viewer.reset();
  }
  // модель — под подписью: камера считает кадр по видимой части
  function fitInset() {
    const bottom = Math.max(...['#readout', '.chart3d', '.prin-btn'].map(sel => {
      const el = $(sel);
      return el?.offsetHeight ? stageBox.clientHeight - el.offsetTop + 4 : 0;
    }));
    viewer.setInsetTop(cap.hidden ? 0 : cap.offsetTop + cap.offsetHeight + 4, cap.hidden ? 0 : bottom);
  }
  function fitStage() {
    if (!cap.hidden) capTop();
    fitInset();
    viewer.reframe();
  }
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(fitStage);
    observer.observe(stageBox); observer.observe(cap);
  }
  function setPrin(on) {
    if (viewer.isolated) viewer.isolate(null);
    if (on) { prin.i = 0; picked = null; viewer.select(null); renderPart(); }
    prin.live = ''; q('.plv').textContent = '';
    prin.on = !!on && prinSteps().length > 0; prin.part = null;
    pBtn.hidden = prin.on || !prinSteps().length; cap.hidden = !prin.on;
    // в «принципе» модели нужно больше места: сцена выше (вкладки уходят ниже), на выходе — как было
    stageBox.classList.toggle('prin-on', prin.on);
    $('#slice').hidden = !look.cut || prin.on;
    if (prin.on) {
      capTop(); prin.short = false;
      // газоанализатор без газа ничего не покажет: для показа — 40 % диапазона (ползунок «Работа» сдвигается)
      if (work && tpl.sim === 'gaz' && !(work.st.c > 0)) { work.st.c = +(dev.signal.range.hi * 0.4).toFixed(1); const sl = document.querySelector('#c'); if (sl) sl.value = work.st.c; }
      showStep();
    } else { viewer.setInsetTop(0); viewer.setPrinciple(null); viewer.reset(); }
  }
  // касание детали вне «принципа» — короткая подпись «что это и зачем» на модели (полностью — вкладка «Деталь»)
  function showPartChip(id) {
    if (prin.on) return;
    const p = id && viewer.info(id);
    if (!p) { cap.hidden = true; prin.part = null; $('#slice').hidden = !look.cut; fitInset(); return; }
    $('#slice').hidden = true;
    q('.inspect').hidden = false;
    q('.inspect').textContent = viewer.isolated ? 'В сборе' : 'Крупно';
    prin.part = id; capTop();
    const info = String(p.info || '').replace(/^По документу:[^.]*\.\s*/, '');
    const first = (info.match(/^.*?[.!?](\s|$)/) || [info])[0].trim();
    q('.pt').textContent = p.name; q('.ptx').textContent = first.length > 170 ? first.slice(0, 168).replace(/\s+\S*$/, '') + '…' : first;
    q('.plv').textContent = ''; q('.pnv').hidden = true; q('.pbody').hidden = !first || !!viewer.isolated;
    q('.pp').hidden = q('.px').hidden = q('.pn').hidden = true; cap.hidden = false;
  }
  q('.inspect').onclick = () => {
    if (viewer.isolated) viewer.isolate(null);
    else {
      if (look.cut) { look.cut = false; viewer.setCut(false); $('[data-v=cut]').setAttribute('aria-pressed', false); }
      viewer.isolate(picked);
    }
    showPartChip(picked);
  };
  pBtn.addEventListener('click', () => setPrin(true));
  q('.pc').addEventListener('click', () => { if (prin.on) setPrin(false); else { if (viewer.isolated) viewer.isolate(null); viewer.select(null); viewer.onPick(null); } });
  q('.pp').addEventListener('click', () => { prin.i--; showStep(); });
  q('.px').addEventListener('click', () => { prin.i++; showStep(); });
  q('.pt').addEventListener('click', () => { if (!prin.on) return; prin.short = !prin.short; q('.pbody').hidden = prin.short; fitInset(); viewer.reset(); });
  addEventListener('resize', () => { if (!cap.hidden) { capTop(); if (prin.on) fitInset(); } });
  // живые числа под подписью шага: ставит цикл расчёта (не чаще 10 раз в секунду)
  const setLive = t => { if (prin.on && t !== prin.live) { prin.live = t; q('.plv').textContent = t; } };

  /* ---------- вид ---------- */
  const look = { explode: false, cut: false, xray: false, labels: false, scheme: false };
  // «Схема» (viewer.setScheme): плоская схема на тех же деталях и том же расчёте; подписи с выносками включаются сами,
  // на выходе — как были до входа
  let labelsBefore = false;
  function setLabels(on) { look.labels = !!on; viewer.setLabels(look.labels); $('[data-v=labels]').setAttribute('aria-pressed', look.labels); }
  document.querySelector('.vtools').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const v = b.dataset.v;
    if (v === 'reset') {
      if (viewer.isolated) { viewer.isolate(null); viewer.select(null); viewer.onPick(null); }
      viewer.reset(); return;
    }
    if (v === 'full') { setFull(!document.body.classList.contains('fs')); return; }
    look[v] = !look[v]; b.setAttribute('aria-pressed', look[v]);
    if (v === 'explode') viewer.setExplode(look[v]);
    if (v === 'cut') {
      if (prin.on) setPrin(false);
      if (viewer.isolated) viewer.isolate(null);
      if (picked) { viewer.select(null); viewer.onPick(null); }
      viewer.setCut(look.cut);
      $('#slice').hidden = !look.cut;
      fitStage();
    }
    if (v === 'xray') viewer.setXray(look[v]);
    if (v === 'labels') viewer.setLabels(look[v]);
    if (v === 'scheme') {
      if (look.scheme) labelsBefore = look.labels;
      viewer.setScheme(look.scheme);
      setLabels(look.scheme ? true : labelsBefore);
      // на выходе камера объёмного вида — как до входа (viewer сам перестроит кадр, если в схеме сменили шаг или разнесение)
      if (prin.on) showStep(); else { if (!cap.hidden) capTop(); fitInset(); if (look.scheme) viewer.reframe(); }
    }
  });

  /* ---------- на весь экран: модель занимает экран, панели прячутся; «Назад» телефона или ✕ — выход ---------- */
  const stage = $('#stage');
  $('#slice input').oninput = e => {
    viewer.setSlice(e.target.valueAsNumber / 100);
    $('#slice output').textContent = e.target.value + ' %';
  };
  function setFull(on, fromHistory) {
    if (on === document.body.classList.contains('fs')) return;
    document.body.classList.toggle('fs', on);
    // Переносим сам регулятор. Диапазон, единицы и расчёт остаются общими.
    if (on) {
      const input = $(generic ? '#workGen input[type=range]' : '#dp');
      const value = $('#' + input.id + 'V');
      const row = input.closest('.f'), label = row.querySelector('label');
      const caption = document.createElement('label');
      caption.htmlFor = input.id; caption.textContent = generic ? (input.dataset.cap || (input.id === 'c' ? 'Газ' : input.id === 'p' ? 'P' : 'Скорость')) : dev.signal.gauge ? 'P' : 'ΔP';
      $('#liveControl').replaceChildren(caption, input, value);
      stage.restoreInput = () => { label.append(value); row.append(input); caption.remove(); };
    } else stage.restoreInput?.();
    document.querySelector('[data-v=full]').setAttribute('aria-pressed', on);
    document.querySelector('[data-v=full]').setAttribute('aria-label', on ? 'Выйти из полного экрана' : 'На весь экран');
    if (on) {
      if (!fromHistory) history.pushState({ fs: 1 }, '');
      try { const r = stage.requestFullscreen ? stage.requestFullscreen({ navigationUI: 'hide' }) : stage.webkitRequestFullscreen && stage.webkitRequestFullscreen(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
    } else {
      try { if (document.fullscreenElement) document.exitFullscreen(); else if (document.webkitFullscreenElement) document.webkitExitFullscreen(); } catch (e) {}
      if (!fromHistory && history.state && history.state.fs) history.back();
    }
    requestAnimationFrame(fitStage);
  }
  addEventListener('popstate', () => { if (document.body.classList.contains('fs')) setFull(false, true); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('fs')) setFull(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('fs')) setFull(false); });

  /* ---------- вкладки ---------- */
  function tab(name) {
    document.querySelectorAll('.tabs3 button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === name));
    for (const t of ['work', 'faults', 'dims', 'part']) $('#tab-' + t).hidden = t !== name;
  }
  document.querySelector('.tabs3').addEventListener('click', e => { const b = e.target.closest('button'); if (b) tab(b.dataset.tab); });

  /* ---------- работа ---------- */
  let st, work = null;
  const srcAllHtml = `Прибор: ${esc(dev.name)}${dev.maker ? ', ' + esc(dev.maker) : ''}. Документ: ${esc(dev.doc)}.${dev.card ? ` Карточка: ${esc(dev.card)}.` : ''}<br><br>${esc(dev.about)}<br><br>${esc(tpl.about)}`;
  if (generic) {
    $('#workDP').hidden = true; $('#workGen').hidden = false;
    // своя вкладка «Работа»: термопреобразователь, регулирующий клапан, показывающий манометр (js/model3d/sim/), остальные — sim/paneli.js
    const { createWork } = await import(tpl.sim === 'termop' ? './sim/termopreobrazovatel.js' : tpl.sim === 'klapan' ? './sim/klapan-pozicioner.js' : tpl.sim === 'manometr' ? './sim/manometr.js' : './sim/paneli.js');
    work = createWork({ dev, tpl, el: $('#workGen'), esc });
    st = work.st;
    $('#srcAll').innerHTML = srcAllHtml;
    let uiT = 0, prev = performance.now();
    const tickG = now => {
      requestAnimationFrame(tickG);
      const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
      const r = work.step(dt, numVals());
      viewer.setSim(Object.assign(work.view(r), { lcd: work.lcd(r) }));
      if (now - uiT < 100) return; uiT = now;
      const ro = work.readout(r);
      $('#roI').textContent = ro.main; $('#roS').textContent = ro.sub;
      if (prin.on) setLive(liveGen(r, ro));
      $('#readout').classList.toggle('alarm', !!ro.alarm); $('#readout').classList.toggle('warn', !!ro.warn);
      work.render(r);
    };
    requestAnimationFrame(tickG);
  } else st = setupDP();
  function setupDP() {
  const s = dev.signal, st = defaults(dev), sim = createSim(dev);
  const precision = Math.min(7, Math.max(2, 4 - Math.floor(Math.log10(s.url.v))));
  const pressure = x => fmt(x, precision).replace(/(,\d*?[1-9])0+$|,0+$/, '$1');
  $('#dp').step = 'any';
  $('#dp').min = dev.rangeCode ? -s.url.v : 0;
  $('#dp').max = s.url.v * 1.15; $('#dp').value = st.dp;
  if (tpl.dpLabel) $('label[for=dp]').firstChild.textContent = tpl.dpLabel + ' ';
  $('#lrv').value = st.lrv; $('#urv').value = st.urv;
  $('#U').max = Math.max(45, s.supply.max);
  $('#damp').min = s.damping.min; $('#damp').max = s.damping.max; $('#damp').step = 'any'; $('#damp').value = st.damping;
  $('#U').value = st.U; $('#R').value = st.R;
  $('#srcRange').textContent = `${s.lrv.src[0].toUpperCase() + s.lrv.src.slice(1)}. ВПИ датчика ${fmt(s.url.v, 2)} ${s.unit} — ${s.url.src}.`;
  $('#srcRange').textContent += ` Минимальная шкала ${s.minSpan.v} ${s.unit} (${s.minSpan.src}).`;
  $('#srcTransfer').textContent = s.transfer.src + '. Отсечка малых расходов — не проверено, не моделируется.';
  $('#srcDamp').textContent = s.damping.src + '.';
  $('#srcAlarm').textContent = s.alarm.src + '.';
  $('#srcSupply').textContent = s.supply.src + '. Сопротивление и напряжение источника задаёте вы.';
  $('#srcAll').innerHTML = `${srcAllHtml}<br><br>${esc(s.static.src)}.`;
  $('#segAlarmSet').innerHTML = Object.entries(s.alarm.sets).map(([k, v]) => `<button type="button" data-v="${k}">${esc(v.name)} ${fmt(v.lo, 2)} / ${fmt(v.hi, 2)}</button>`).join('');
  function seg(id, key) {
    const el = $(id), paint = () => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st[key]));
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st[key] = b.dataset.v; paint(); });
    paint();
  }
  seg('#segTransfer', 'transfer'); seg('#segAlarmSet', 'alarmSet'); seg('#segAlarmLvl', 'alarmLevel');
  $('#dp').addEventListener('input', e => { st.dp = num(e.target.value); });
  $('#points').onclick = e => {
    const button = e.target.closest('button');
    if (!button) return;
    $('#dp').value = st.lrv + (st.urv - st.lrv) * Number(button.dataset.pct) / 100;
    $('#dp').dispatchEvent(new Event('input'));
  };
  $('#damp').addEventListener('input', e => { st.damping = num(e.target.value); });
  $('#U').addEventListener('input', e => { st.U = num(e.target.value); });
  $('#R').addEventListener('input', e => { st.R = num(e.target.value); });
  for (const id of ['lrv', 'urv']) $('#' + id).addEventListener('input', e => {
    const v = num(e.target.value); if (!isFinite(v)) return;
    st[id] = v;
    $('#dp').min = Math.min(dev.rangeCode ? -s.url.v : 0, st.lrv, st.urv);
    $('#dp').max = Math.max(s.url.v * 1.15, st.lrv, st.urv);
    st.dp = $('#dp').valueAsNumber;
    $('#rangeWarn').innerHTML = checkRange(dev, st.lrv, st.urv).map(w => `<div class="note">${esc(w)}</div>`).join('');
  });

  for (const id of ['lrv', 'urv']) $('#' + id).onchange = e => {
    if (!Number.isFinite(num(e.target.value))) e.target.value = st[id];
  };
  const STATE = { ok: 'норма', range: 'вне шкалы', alarm: 'авария', open: 'обрыв', nopower: 'нет питания' };
  let uiT = 0, prev = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
    const r = sim.step(st, dt);
    const off = r.state === 'open' || r.state === 'nopower';
    viewer.setSim({
      defl: r.defl, flow: tpl.flowFixed !== undefined ? tpl.flowFixed : Math.sqrt(Math.max(0, st.dp) / s.url.v),
      eqOpen: st.faults.has('eq_open'), plugH: st.faults.has('clog_H'), plugL: st.faults.has('clog_L'),
      lcd: off ? '' : `${r.I.toFixed(2)}\nмА  ${Math.max(0, Math.min(100, r.pct)).toFixed(1)} %`
    });
    if (now - uiT < 100) return; uiT = now;
    for (const button of $('#points').children) {
      const match = st.urv !== st.lrv && Math.abs(100 * (st.dp - st.lrv) / (st.urv - st.lrv) - Number(button.dataset.pct)) < 0.001;
      if (button.getAttribute('aria-pressed') !== String(match)) button.setAttribute('aria-pressed', match);
    }
    $('#dpV').textContent = `${pressure(st.dp)} ${s.unit}`;
    $('#dampV').textContent = `${fmt(st.damping, 2)} с`;
    $('#UV').textContent = `${fmt(st.U, 1)} В`;
    $('#RV').textContent = `${fmt(st.R)} Ом · Rmax ${fmt(Math.max(0, r.Rmax))} Ом`;
    $('#kSensed').textContent = `${pressure(r.sensed)} ${s.unit}`;
    $('#kPct').textContent = `${fmt(r.pct, 1)} %`;
    $('#kI').textContent = `${fmt(r.I, 2)} мА`;
    $('#kState').textContent = r.limited ? 'упор по контуру' : STATE[r.state];
    $('#roI').textContent = `${fmt(r.I, 2)} мА`;
    $('#roS').textContent = `${pressure(r.sensed)} ${s.unit} · ${r.limited ? 'упор по контуру' : STATE[r.state]}`;
    if (prin.on) {
      // расход по перепаду: Q/Qмакс = √(ΔP/ΔPвпи); ток — по настройке (линейная по ΔP или с корнем — тогда по Q)
      const qv = qFromDp(st.dp, st.urv) * 100;
      setLive(s.gauge ? `P ${pressure(st.dp)} ${s.unit} → ${fmt(r.pct, 1)} % шкалы → ${fmt(r.I, 2)} мА`
        : st.dp < 0 || st.urv <= 0 ? `ΔP ${pressure(st.dp)} ${s.unit} → ${fmt(r.I, 2)} мА · расчёт расхода недоступен`
        : `ΔP ${pressure(st.dp)} ${s.unit} → Q ≈ ${fmt(qv, 0)} % Qмакс → ${fmt(r.I, 2)} мА${st.transfer === 'sqrt' ? ' (корень)' : ''}`);
    }
    const ro = $('#readout'); ro.classList.toggle('alarm', r.state === 'alarm' || off); ro.classList.toggle('warn', r.state === 'range' || r.limited);
    const html = r.notes.map(n => `<div class="note">${esc(n)}</div>`).join('');
    if ($('#notes').innerHTML !== html) $('#notes').innerHTML = html;
  }
  requestAnimationFrame(tick);
  return st;
  }

  // живая строка для расходомеров и газоанализатора — из того же расчёта, что вкладка «Работа»
  function liveGen(r, ro) {
    if (work && work.live) return work.live(r);
    if (tpl.sim === 'uz' && r.beams && r.beams.length) { const b = r.beams[Math.floor(r.beams.length / 2)]; return `tAB ${fmt(b.tAB * 1e6, 2)} мкс · tBA ${fmt(b.tBA * 1e6, 2)} мкс · Δt ${fmt(b.dt * 1e9, 0)} нс → ${fmt(r.Q, 1)} м³/ч`; }
    if (tpl.sim === 'vihr') return `f = ${fmt(r.fSeen, 1)} Гц → Q ${fmt(r.Q, 2)} м³/ч → ${fmt(r.I, 2)} мА`;
    if (tpl.sim === 'termo') return `нагрев ${fmt(r.Pseen, 2)} Вт → ${fmt(r.Qm, 1)} кг/ч → ${fmt(r.I, 2)} мА`;
    if (tpl.sim === 'termop') return r.pv === null ? `авария → ${fmt(r.I, 2)} мА` : `${fmt(r.Tw, 1)} °C → ${r.vid === 0 ? fmt(r.Rm, 2) + ' Ом' : fmt(r.E, 3) + ' мВ'} → ${fmt(r.pv, 1)} °C → ${fmt(r.I, 2)} мА`;
    if (tpl.sim === 'gaz') return `у сенсора ${fmt(r.cin, 1)} ${dev.signal.range.unit} → ${fmt(r.I, 2)} мА`;
    return ro.main + (ro.sub ? ' · ' + ro.sub : '');
  }

  /* ---------- неисправности ---------- */
  function setFault(id, on) {
    if (on) st.faults.add(id); else st.faults.delete(id);
    renderFaults();
    const parts = []; for (const f of tpl.faults) if (st.faults.has(f.id) && holds(f.when)) parts.push(...f.parts);
    viewer.setFaultParts(parts);
    if (!$('#tab-part').hidden) renderPart();
  }
  const faultSrc = f => {
    const d = dev.faults?.[f.id]?.doc;
    return `${d ? `<span class="tag doc">из документа</span> <span class="src">${esc(d)}</span>` : ''}${f.typical ? `${d ? '<br>' : ''}<span class="tag nv">поведение типовое, не из документа</span>` : ''}`;
  };
  const searchBtn = (q, label = 'Найти в справочнике') => q ? `<button type="button" data-q="${esc(q)}">${label}</button>` : '';
  function faultCard(f) {
    const on = st.faults.has(f.id);
    return `<div class="fault${on ? ' on' : ''}"><div class="h"><b>${esc(f.name)}</b><button type="button" class="sw" data-f="${f.id}" aria-pressed="${on}" aria-label="${on ? 'Выключить' : 'Включить'}: ${esc(f.name)}"></button></div>
      <p>${esc(f.what)}</p><p><b class="chk">Что проверить:</b> ${esc(f.check)}</p><div>${faultSrc(f)}</div>
      <div class="row">${searchBtn(f.search)}<button type="button" data-show="${f.parts[0].split('#')[0]}">Показать деталь</button></div></div>`;
  }
  function renderFaults() {
    for (const f of tpl.faults) if (!holds(f.when)) st.faults.delete(f.id);   // неисправность чужого варианта (другой сенсор) снимается
    $('#faultList').innerHTML = tpl.faults.filter(f => holds(f.when)).map(faultCard).join('');
  }
  renderFaults();
  $('#faultsOff').addEventListener('click', () => { st.faults.clear(); setFault('', false); });

  /* ---------- деталь ---------- */
  let picked = null;
  $('#partSelect').onchange = e => {
    const id = e.target.value || null;
    if (prin.on) setPrin(false);
    if (viewer.isolated) viewer.isolate(null);
    viewer.select(id); viewer.onPick(id);
    stage.scrollIntoView({ block: 'nearest' });
  };
  function renderPart() {
    $('#partSelect').innerHTML = '<option value="">Вся сборка и рисунки документа</option>' +
      viewer.picks().map(p => `<option value="${esc(p.id)}"${picked === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
    const p = picked && viewer.info(picked);
    if (!p) { $('#partBox').innerHTML = '<p class="empty">Коснитесь детали на модели или подписи.</p>' + docHtml(); return; }
    const faults = tpl.faults.filter(f => f.parts.some(x => x.split('#')[0] === p.id) && holds(f.when));
    const dims = tpl.params.filter(x => x.parts.includes(p.id));
    $('#partBox').innerHTML = `<section class="panel"><h2>Деталь</h2><b class="part-name">${esc(p.name)}</b><p class="part-info">${esc(p.info)}</p>
      ${p.search ? `<button type="button" class="primary wide" data-q="${esc(p.search)}">Найти в справочнике</button><p class="src">Вопрос «${esc(p.search)}» по прибору ${esc(dev.device)}.</p>` : ''}</section>
      ${dims.length ? `<section class="panel"><h2>Размеры</h2>${dims.map(d => `<div class="meta tight"><span>${esc(d.sym ? d.sym + ' — ' : '')}${esc(d.name)}</span><b class="mono">${esc(choiceName(d))}${d.unit && !d.choice ? ' ' + d.unit : ''}</b></div><span class="tag ${statusOf(d)[0]}">${esc(statusOf(d)[1])}</span>`).join('')}
        <button type="button" class="wide mt" data-tab="dims">Изменить размеры</button></section>` : ''}
      ${faults.length ? `<h2 class="cap sec">Неисправности на этой детали</h2>${faults.map(faultCard).join('')}` : ''}`;
  }
  // рисунки документа и подписи к ним: что из них есть на модели (нажатие — показать деталь)
  function docHtml() {
    const rows = legend.rows.filter(r => r.n).slice(0, 40);
    if (!pics.length && !rows.length) return dev.user ? '<p class="src lead">В тексте документа не нашлось подписей к рисункам устройства — названия деталей по шаблону.</p>' : '';
    const byPage = new Map(); rows.forEach(r => { if (!byPage.has(r.p)) byPage.set(r.p, []); byPage.get(r.p).push(r); });
    const names = new Map(viewer.picks().map(x => [x.id, x.name]));
    return `<section class="panel"><h2>Как в документе</h2>
      ${pics.map(x => `<figure class="docfig"><img src="${x.src}" alt=""><figcaption class="src">${esc(x.cap || 'Рисунок')} · с. ${x.p}</figcaption></figure>`).join('')}
      ${[...byPage].map(([pg, rs]) => `<p class="src lead">Подписи к рисунку, с. ${pg}:</p>${rs.map(r => `<div class="meta tight"><span>${esc(r.n)}  ${esc(r.t)}</span>${r.pick && names.has(r.pick) ? `<button type="button" data-show="${esc(r.pick)}">На модели</button>` : '<b class="mono dimmed">нет на модели</b>'}</div>`).join('')}`).join('')}
      <p class="src">Названия деталей на модели взяты из этих подписей. Форма — по шаблону и признакам из текста, это не чертёж.</p></section>`;
  }
  viewer.onPick = id => { picked = id; renderPart(); if (id) tab('part'); showPartChip(id); };
  renderPart();

  /* ---------- размеры ---------- */
  $('#dimsAbout').textContent = dev.about;
  function choiceName(p) { if (!p.choice) return valueOf(p); const c = p.choice.find(x => x[0] === Number(valueOf(p))); return c ? c[1] : valueOf(p); }
  function renderDims() {
    const one = p => {
      const [cls, txt] = statusOf(p);
      if (p.choice) return `<div class="dim3 text"><div class="n"><b>${esc(p.name)}</b><br><span class="tag ${cls === 'nv' ? 'me' : cls}">${cls === 'nv' ? 'по умолчанию · выберите' : esc(txt)}</span></div><select class="num" data-p="${p.id}">${p.choice.map(([v, n]) => `<option value="${v}"${Number(valueOf(p)) === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`;
      if (p.text) return `<div class="dim3 text"><div class="n">${esc(p.name)}<br><span class="tag ${cls}">${esc(txt)}</span></div><input class="num" data-p="${p.id}" type="text" value="${esc(valueOf(p))}"></div>`;
      return `<div class="dim3"><div class="s">${esc(p.sym)}</div><div class="n">${esc(p.name)}${p.unit ? ', ' + p.unit : ''}<br><span class="tag ${cls}">${esc(txt)}</span></div>
        <input class="num" data-p="${p.id}" type="number" inputmode="decimal" min="${p.min}" max="${p.max}" step="${p.step || 1}" value="${esc(valueOf(p))}"></div>`;
    };
    // сначала конструкция (исполнение, корпус, число лучей… — признаки из текста документа), потом размеры
    const cons = tpl.params.filter(p => p.cons), dims = tpl.params.filter(p => !p.cons);
    $('#dimList').innerHTML = (cons.length ? `<h2 class="cap sec">Конструкция по документу</h2>${cons.map(one).join('')}<h2 class="cap sec">Размеры</h2>` : '') + dims.map(one).join('');
  }
  renderDims();
  function refreshGeometry() {
    saveMine(); vals = allValues();
    rebuild();
    if (picked && !viewer.info(picked)) { picked = null; showPartChip(null); }
    setFault('', false);
    if ($('#tab-part').hidden) renderPart();
    viewer.focus([]);
  }
  $('#dimList').addEventListener('focusin', e => { const p = tpl.params.find(x => x.id === e.target.dataset.p); if (p) viewer.focus(p.parts); });
  $('#dimList').addEventListener('focusout', () => viewer.focus([]));
  $('#dimList').addEventListener('change', e => {
    const p = tpl.params.find(x => x.id === e.target.dataset.p); if (!p) return;
    if (p.text) mine[p.id] = e.target.value.trim().slice(0, 80);
    else {
      let v = num(e.target.value);
      if (!Number.isFinite(v)) { toast('Нужно число.'); e.target.value = valueOf(p); return; }
      if (!p.choice && (v < p.min || v > p.max)) {
        v = Math.min(p.max, Math.max(p.min, v));
        toast(`Для шаблона ${p.sym}: от ${p.min} до ${p.max} ${p.unit || ''}.`);
      }
      mine[p.id] = v;
    }
    refreshGeometry();
    // Не заменять остальные поля при переходе между ними с клавиатуры.
    e.target.value = valueOf(p);
    const tag = e.target.closest('.dim3').querySelector('.tag');
    tag.className = 'tag me'; tag.textContent = 'введено вами';
  });
  $('#dimsReset').addEventListener('click', () => {
    mine = {}; refreshGeometry(); renderDims();
    toast('Восстановлены данные документа и исходные параметры шаблона.');
  });

  /* ---------- общие кнопки: поиск, показать деталь, переключатели ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f) setFault(b.dataset.f, !st.faults.has(b.dataset.f));
    else if (b.dataset.q) {
      location.href = `index.html?q=${encodeURIComponent(b.dataset.q)}&pribor=${encodeURIComponent(dev.device)}`;
    }
    else if (b.dataset.show) {
      if (prin.on) setPrin(false);
      if (viewer.isolated) viewer.isolate(null);
      viewer.select(b.dataset.show); viewer.onPick(b.dataset.show);
      stage.scrollIntoView({ block: 'nearest' });
    }
    else if (b.dataset.tab && !b.closest('.tabs3')) tab(b.dataset.tab);
  });
})();
