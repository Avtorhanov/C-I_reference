/* 3D-стенд (3d.html): прибор из js/model3d/pribory/<id>.json по шаблону из js/model3d/shablony/<шаблон>.json;
 * 3d.html?model=<id> — модель, созданная в справочнике по документу (localStorage «toir-3d-modeli», js/model3d/analiz.js).
 * Кнопка ⛶ — модель на весь экран (Fullscreen API, а где его нет, как на iPhone, — на весь экран окна); «Назад» выходит.
 * Вкладки: работа (сигнал и настройка), неисправности, размеры (спросить недостающее), деталь (поиск в справочнике).
 * Введённые размеры хранятся на телефоне: localStorage «toir-3d-<id прибора>».
 * С 16.12: у шаблона поле sim — dp (датчик разности давлений, js/model3d/signal.js), uz, vihr, gaz (js/model3d/sim/);
 * параметр с choice — выбор варианта (первичный элемент, вид сенсора), неисправность с when — только для своего варианта. */
import { createViewer } from './viewer.js';
import { createSim, defaults, checkRange, fmt } from './signal.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const qs = new URLSearchParams(location.search), userId = qs.get('model'), devId = qs.get('pribor') || 'rosemount-3051cd';
function userModel(id) { try { return (JSON.parse(localStorage.getItem('toir-3d-modeli') || '[]') || []).find(m => m.id === id) || null; } catch (e) { return null; } }

let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500); }

(async () => {
  let dev, tpl;
  try {
    dev = userId ? userModel(userId) : await (await fetch(`js/model3d/pribory/${devId}.json`)).json();
    if (!dev) throw new Error('нет модели');
    tpl = await (await fetch(`js/model3d/shablony/${dev.template}.json`)).json();
  } catch (e) { $('#sub').textContent = 'Не удалось открыть описание прибора.'; return; }
  // справочник рядом? (в отдельной пробной странице его нет — тогда без кнопки «назад» и без перехода в поиск)
  const hasApp = await fetch('js/spravochnik.js', { method: 'HEAD' }).then(r => r.ok).catch(() => false);
  if (!hasApp) $('#back').hidden = true;

  $('#ttl').textContent = dev.name;
  $('#sub').textContent = `${dev.isa.split(' ')[0]} · шаблон «${tpl.name.split(',')[0].toLowerCase()}» · ${dev.user ? 'по документу' : 'проба'}`;
  document.title = `${dev.name} — 3D`;

  /* ---------- размеры: шаблон ← документ ← пользователь ---------- */
  const KEY = 'toir-3d-' + dev.id;
  let mine = {}; try { mine = JSON.parse(localStorage.getItem(KEY) || '{}').values || {}; } catch (e) {}
  const saveMine = () => { try { localStorage.setItem(KEY, JSON.stringify({ values: mine })); } catch (e) {} };
  const valueOf = p => mine[p.id] ?? dev.values[p.id]?.v ?? p.def;
  const statusOf = p => mine[p.id] !== undefined ? ['me', 'введено вами'] : dev.values[p.id] ? ['doc', 'из документа, ' + dev.values[p.id].src] : ['nv', 'не проверено · размер шаблона'];
  const allValues = () => Object.fromEntries(tpl.params.map(p => [p.id, valueOf(p)]));
  let vals = allValues();
  const numVals = () => Object.fromEntries(Object.entries(vals).filter(([, v]) => typeof v === 'number' || /^-?[\d.]+$/.test(String(v))).map(([k, v]) => [k, Number(v)]));
  const holds = expr => { if (!expr) return true; try { const nv = numVals(); return !!new Function(...Object.keys(nv), `return (${expr});`)(...Object.values(nv)); } catch (e) { return true; } };
  const generic = !!tpl.sim && tpl.sim !== 'dp';

  // детали по рисункам документа: строка подписи к рисунку («1 Крышка клеммного отсека») → деталь шаблона по её docKey.
  // Название детали на модели и в подписи — как в документе, со страницей и номером позиции.
  const legend = (() => {
    const names = {}, rows = [], keys = [];
    for (const p of tpl.parts) if (p.docKey) { const pick = p.group || p.id; if (!keys.find(k => k.pick === pick)) { try { keys.push({ pick, re: new RegExp(p.docKey, 'iu') }); } catch (e) {} } }
    const short = t => { t = t.replace(/\s+/g, ' ').replace(/[\s.;:,–—-]+$/, '').trim(); t = t.length > 60 ? t.slice(0, 58).replace(/\s+\S*$/, '') + '…' : t; return t.charAt(0).toUpperCase() + t.slice(1); };
    for (const it of dev.docParts || []) {
      const k = keys.find(k => k.re.test(it.t)), row = Object.assign({}, it, { pick: k ? k.pick : null });
      rows.push(row);
      if (k && !names[k.pick] && (it.n || it.t.length <= 40)) names[k.pick] = { name: short(it.t), src: `с. ${it.p}${it.n ? ', поз. ' + it.n : ''}` };
    }
    return { names, rows };
  })();
  let pics = []; try { pics = JSON.parse(localStorage.getItem('toir-3d-pics-' + dev.id) || '[]') || []; } catch (e) {}
  const viewer = createViewer({ canvas: $('#cv'), labels: $('#labels') });
  const rebuild = () => viewer.build(tpl, vals, { names: legend.names });
  rebuild();
  window.toir3d = viewer;   // для проверки в Playwright: toir3d.triangles

  /* ---------- вид ---------- */
  const look = { explode: false, cut: false, xray: false, labels: false };
  document.querySelector('.vtools').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const v = b.dataset.v;
    if (v === 'reset') { viewer.reset(); return; }
    if (v === 'full') { setFull(!document.body.classList.contains('fs')); return; }
    look[v] = !look[v]; b.setAttribute('aria-pressed', look[v]);
    if (v === 'explode') viewer.setExplode(look[v]);
    if (v === 'cut') viewer.setCut(look[v]);
    if (v === 'xray') viewer.setXray(look[v]);
    if (v === 'labels') viewer.setLabels(look[v]);
  });

  /* ---------- на весь экран: модель занимает экран, панели прячутся; «Назад» телефона или ✕ — выход ---------- */
  const stage = $('#stage');
  function setFull(on, fromHistory) {
    if (on === document.body.classList.contains('fs')) return;
    document.body.classList.toggle('fs', on);
    document.querySelector('[data-v=full]').setAttribute('aria-pressed', on);
    document.querySelector('[data-v=full]').setAttribute('aria-label', on ? 'Выйти из полного экрана' : 'На весь экран');
    if (on) {
      if (!fromHistory) history.pushState({ fs: 1 }, '');
      try { const r = stage.requestFullscreen ? stage.requestFullscreen({ navigationUI: 'hide' }) : stage.webkitRequestFullscreen && stage.webkitRequestFullscreen(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
    } else {
      try { if (document.fullscreenElement) document.exitFullscreen(); else if (document.webkitFullscreenElement) document.webkitExitFullscreen(); } catch (e) {}
      if (!fromHistory && history.state && history.state.fs) history.back();
    }
    setTimeout(() => viewer.reset(), 60);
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
    const { createWork } = await import('./sim/paneli.js');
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
      $('#readout').classList.toggle('alarm', !!ro.alarm); $('#readout').classList.toggle('warn', !!ro.warn);
      work.render(r);
    };
    requestAnimationFrame(tickG);
  } else st = setupDP();
  function setupDP() {
  const s = dev.signal, st = defaults(dev), sim = createSim(dev);
  $('#dp').max = (s.url.v * 1.15).toFixed(1); $('#dp').value = st.dp;
  if (tpl.dpLabel) $('label[for=dp]').firstChild.textContent = tpl.dpLabel + ' ';
  $('#lrv').value = st.lrv; $('#urv').value = st.urv;
  $('#damp').min = s.damping.min; $('#damp').max = 10; $('#damp').value = st.damping;
  $('#U').value = st.U; $('#R').value = st.R;
  $('#srcRange').textContent = `${s.lrv.src[0].toUpperCase() + s.lrv.src.slice(1)}. ВПИ датчика ${fmt(s.url.v, 2)} ${s.unit} — ${s.url.src}.`;
  $('#srcTransfer').textContent = s.transfer.src + '. Отсечка малых расходов — не проверено, не моделируется.';
  $('#srcDamp').textContent = s.damping.src + '. Ползунок до 10 с, в приборе до 60 с.';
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
  const num = v => Number(String(v).replace(',', '.'));
  $('#dp').addEventListener('input', e => { st.dp = num(e.target.value); });
  $('#damp').addEventListener('input', e => { st.damping = num(e.target.value); });
  $('#U').addEventListener('input', e => { st.U = num(e.target.value); });
  $('#R').addEventListener('input', e => { st.R = num(e.target.value); });
  for (const id of ['lrv', 'urv']) $('#' + id).addEventListener('input', e => {
    const v = num(e.target.value); if (!isFinite(v)) return;
    st[id] = v;
    $('#rangeWarn').innerHTML = checkRange(dev, st.lrv, st.urv).map(w => `<div class="note">${esc(w)}</div>`).join('');
  });

  const STATE = { ok: 'норма', range: 'вне шкалы', alarm: 'авария', open: 'обрыв', nopower: 'нет питания' };
  let last = null, uiT = 0, prev = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
    const r = sim.step(st, dt); last = r;
    const off = r.state === 'open' || r.state === 'nopower';
    viewer.setSim({
      defl: r.defl, flow: tpl.flowFixed !== undefined ? tpl.flowFixed : Math.sqrt(Math.max(0, st.dp) / s.url.v),
      eqOpen: st.faults.has('eq_open'), plugH: st.faults.has('clog_H'), plugL: st.faults.has('clog_L'),
      lcd: off ? '' : `${r.I.toFixed(2)}\nмА  ${Math.max(0, Math.min(100, r.pct)).toFixed(1)} %`
    });
    if (now - uiT < 100) return; uiT = now;
    $('#dpV').textContent = `${fmt(st.dp, 1)} ${s.unit}`;
    $('#dampV').textContent = `${fmt(st.damping, 1)} с`;
    $('#UV').textContent = `${fmt(st.U, 1)} В`;
    $('#RV').textContent = `${fmt(st.R)} Ом · Rmax ${fmt(Math.max(0, r.Rmax))} Ом`;
    $('#kSensed').textContent = `${fmt(r.sensed, 1)} ${s.unit}`;
    $('#kPct').textContent = `${fmt(r.pct, 1)} %`;
    $('#kI').textContent = `${fmt(r.I, 2)} мА`;
    $('#kState').textContent = r.limited ? 'упор по контуру' : STATE[r.state];
    $('#roI').textContent = `${fmt(r.I, 2)} мА`;
    $('#roS').textContent = `${fmt(r.sensed, 1)} ${s.unit} · ${r.limited ? 'упор по контуру' : STATE[r.state]}`;
    const ro = $('#readout'); ro.classList.toggle('alarm', r.state === 'alarm' || off); ro.classList.toggle('warn', r.state === 'range' || r.limited);
    const html = r.notes.map(n => `<div class="note">${esc(n)}</div>`).join('');
    if ($('#notes').innerHTML !== html) $('#notes').innerHTML = html;
  }
  requestAnimationFrame(tick);
  return st;
  }

  /* ---------- неисправности ---------- */
  function setFault(id, on) {
    if (on) st.faults.add(id); else st.faults.delete(id);
    const parts = []; for (const f of tpl.faults) if (st.faults.has(f.id) && holds(f.when)) parts.push(...f.parts);
    viewer.setFaultParts(parts);
    renderFaults(); if (!$('#tab-part').hidden) renderPart();
  }
  const faultSrc = f => {
    const d = dev.faults?.[f.id]?.doc;
    return `${d ? `<span class="tag doc">из документа</span> <span class="src">${esc(d)}</span>` : ''}${f.typical ? `${d ? '<br>' : ''}<span class="tag nv">поведение типовое, не из документа</span>` : ''}`;
  };
  const searchBtn = (q, label = 'Найти в справочнике') => q ? `<button type="button" data-q="${esc(q)}">${label}</button>` : '';
  function faultCard(f) {
    const on = st.faults.has(f.id);
    return `<div class="fault${on ? ' on' : ''}"><div class="h"><b>${esc(f.name)}</b><button type="button" class="sw" data-f="${f.id}" aria-pressed="${on}" aria-label="${on ? 'Выключить' : 'Включить'}: ${esc(f.name)}"></button></div>
      <p>${esc(f.what)}</p><p><b style="color:var(--lbl);font-size:12.5px">Что проверить:</b> ${esc(f.check)}</p><div>${faultSrc(f)}</div>
      <div class="row">${searchBtn(f.search)}<button type="button" data-show="${f.parts[0]}">Показать деталь</button></div></div>`;
  }
  function renderFaults() {
    for (const f of tpl.faults) if (!holds(f.when)) st.faults.delete(f.id);   // неисправность чужого варианта (другой сенсор) снимается
    $('#faultList').innerHTML = tpl.faults.filter(f => holds(f.when)).map(faultCard).join('');
  }
  renderFaults();
  $('#faultsOff').addEventListener('click', () => { st.faults.clear(); setFault('', false); });

  /* ---------- деталь ---------- */
  let picked = null;
  function renderPart() {
    const p = picked && viewer.info(picked);
    if (!p) { $('#partBox').innerHTML = '<p class="empty">Коснитесь детали на модели или подписи.</p>' + docHtml(); return; }
    const faults = tpl.faults.filter(f => f.parts.includes(p.id) && holds(f.when));
    const dims = tpl.params.filter(x => x.parts.includes(p.id));
    $('#partBox').innerHTML = `<section class="panel"><h2>Деталь</h2><b style="font-size:18px">${esc(p.name)}</b><p style="margin:8px 0 12px;color:var(--sub);font-size:14px;line-height:1.45">${esc(p.info)}</p>
      ${p.search ? `<button type="button" class="primary wide" data-q="${esc(p.search)}">Найти в справочнике</button><p class="src">Вопрос «${esc(p.search)}» по прибору ${esc(dev.device)}.</p>` : ''}</section>
      ${dims.length ? `<section class="panel"><h2>Размеры</h2>${dims.map(d => `<div class="meta" style="padding:4px 0"><span>${esc(d.sym ? d.sym + ' — ' : '')}${esc(d.name)}</span><b class="mono">${esc(choiceName(d))}${d.unit && !d.choice ? ' ' + d.unit : ''}</b></div><span class="tag ${statusOf(d)[0]}">${esc(statusOf(d)[1])}</span>`).join('')}
        <button type="button" class="wide" style="margin-top:10px" data-tab="dims">Изменить размеры</button></section>` : ''}
      ${faults.length ? `<h2 class="cap" style="margin:4px 2px 8px">Неисправности на этой детали</h2>${faults.map(faultCard).join('')}` : ''}`;
  }
  // рисунки документа и подписи к ним: что из них есть на модели (нажатие — показать деталь)
  function docHtml() {
    const rows = legend.rows.filter(r => r.n).slice(0, 40);
    if (!pics.length && !rows.length) return dev.user ? '<p class="src" style="margin:10px 2px">В тексте документа не нашлось подписей к рисункам устройства — названия деталей по шаблону.</p>' : '';
    const byPage = new Map(); rows.forEach(r => { if (!byPage.has(r.p)) byPage.set(r.p, []); byPage.get(r.p).push(r); });
    const names = new Map(viewer.picks().map(x => [x.id, x.name]));
    return `<section class="panel"><h2>Как в документе</h2>
      ${pics.map(x => `<figure style="margin:0 0 12px"><img src="${x.src}" alt="" style="width:100%;border-radius:10px;background:#fff"><figcaption class="src">${esc(x.cap || 'Рисунок')} · с. ${x.p}</figcaption></figure>`).join('')}
      ${[...byPage].map(([pg, rs]) => `<p class="src" style="margin:6px 0 4px">Подписи к рисунку, с. ${pg}:</p>${rs.map(r => `<div class="meta" style="padding:4px 0"><span>${esc(r.n)}  ${esc(r.t)}</span>${r.pick && names.has(r.pick) ? `<button type="button" data-show="${esc(r.pick)}">На модели</button>` : '<b class="mono" style="color:var(--sub)">нет на модели</b>'}</div>`).join('')}`).join('')}
      <p class="src">Названия деталей на модели взяты из этих подписей. Форма — по шаблону и признакам из текста, это не чертёж.</p></section>`;
  }
  viewer.onPick = id => { picked = id; renderPart(); if (id) tab('part'); };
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
    $('#dimList').innerHTML = (cons.length ? `<h2 class="cap" style="margin:6px 2px 8px">Конструкция по документу</h2>${cons.map(one).join('')}<h2 class="cap" style="margin:16px 2px 8px">Размеры</h2>` : '') + dims.map(one).join('');
  }
  renderDims();
  let rebuildT = 0;
  $('#dimList').addEventListener('focusin', e => { const p = tpl.params.find(x => x.id === e.target.dataset.p); if (p) viewer.focus(p.parts); });
  $('#dimList').addEventListener('focusout', () => viewer.focus([]));
  $('#dimList').addEventListener('change', e => {
    const p = tpl.params.find(x => x.id === e.target.dataset.p); if (!p) return;
    if (p.text) { mine[p.id] = e.target.value.trim(); saveMine(); vals = allValues(); if (p.parts && p.parts.length) rebuild(); renderDims(); return; }
    if (p.choice) {
      mine[p.id] = Number(e.target.value); saveMine(); vals = allValues();
      rebuild(); renderFaults(); setFault('', false); viewer.focus(p.parts); renderDims();
      toast(`${p.name}: ${choiceName(p)}.`); return;
    }
    let v = num(e.target.value);
    if (!isFinite(v)) { toast('Нужно число.'); e.target.value = valueOf(p); return; }
    if (v < p.min || v > p.max) { v = Math.min(p.max, Math.max(p.min, v)); toast(`Для шаблона ${p.sym}: от ${p.min} до ${p.max}${p.unit ? ' ' + p.unit : ''}.`); }
    mine[p.id] = v; saveMine(); vals = allValues();
    clearTimeout(rebuildT); rebuildT = setTimeout(() => { rebuild(); viewer.setFaultParts([...st.faults].flatMap(id => tpl.faults.find(f => f.id === id)?.parts || [])); viewer.focus(p.parts); renderDims(); }, 150);
  });
  $('#dimsReset').addEventListener('click', () => { mine = {}; saveMine(); vals = allValues(); rebuild(); renderFaults(); renderDims(); toast('Размеры шаблона по умолчанию — не проверено.'); });

  /* ---------- общие кнопки: поиск, показать деталь, переключатели ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f) setFault(b.dataset.f, !st.faults.has(b.dataset.f));
    else if (b.dataset.q) {
      if (!hasApp) { toast('Здесь справочника нет — откройте модель из приложения: кнопка 3D в меню.'); return; }
      location.href = `index.html?q=${encodeURIComponent(b.dataset.q)}&pribor=${encodeURIComponent(dev.device)}`;
    }
    else if (b.dataset.show) { picked = b.dataset.show; viewer.select(picked); renderPart(); tab('part'); }
    else if (b.dataset.tab && !b.closest('.tabs3')) tab(b.dataset.tab);
  });
})();
