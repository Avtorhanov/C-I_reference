/* Вкладка «Работа» 3D-стенда для расходомеров и газоанализатора: ползунки, показатели, пометки, источники.
 * Расчёт — js/model3d/sim/raschet.js; датчик разности давлений — прежняя вкладка (js/model3d/signal.js) в 3d.html.
 * createWork({ dev, tpl, el, esc }) → { st, step(dt, vals) → r, render(r), view(r) → состояние модели, readout(r), lcd(r) }.
 * Файл: js/model3d/sim/paneli.js */
import { uzDefaults, uzSim, vihrDefaults, vihrSim, gazDefaults, gazSim, termoDefaults, termoSim, GASES, fmt } from './raschet.js';

const num = v => Number(String(v).replace(',', '.'));
// диапазон с единицами не переносится: неразрывный пробел и соединители слова вокруг «–» и «/» (без CSS)
const nb = t => t.replace(/ /g, '\u00a0').replace(/[–/]/g, c => '\u2060' + c + '\u2060');
const kv = items => `<div class="kv">${items.map(([id, t]) => `<div><small>${t}</small><b id="${id}">—</b></div>`).join('')}</div>`;
const slider = (id, label, min, max, step, val) => `<div class="f"><label for="${id}">${label} <span id="${id}V"></span></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;

export function createWork({ dev, tpl, el, esc }) {
  const s = dev.signal, $ = id => el.querySelector('#' + id) || document.querySelector('#liveControl #' + id);
  const src = (t, x) => `<p class="src">${esc(t)}${x ? ' — ' + esc(x) : ''}</p>`;
  const setText = (id, t) => { const e = $(id); if (e && e.textContent !== t) e.textContent = t; };
  const notesHtml = r => r.notes.map(n => `<div class="note">${esc(n)}</div>`).join('');
  let paintNotes = r => { const h = notesHtml(r); if ($('notesG').innerHTML !== h) $('notesG').innerHTML = h; };

  if (tpl.sim === 'uz') {
    const st = uzDefaults(dev), sim = uzSim(dev);
    el.innerHTML = slider('v', 'Средняя скорость потока', -s.vmax.v / 2, s.vmax.v, 0.1, st.v)
      + kv([['kQ', 'Расход'], ['gI', 'Ток'], ['kVm', 'Vm по лучам'], ['kSt', 'Состояние']])
      + kv([['kAB', 'tAB, по потоку'], ['kBA', 'tBA, против'], ['kDt', 'tBA − tAB'], ['kCh', 'Пути, снизу вверх']])
      + `<div id="notesG"></div>
      <details class="panel" open><summary>Как это работает</summary>
        <p class="src">${esc(s.principle.src)}</p>
        <p class="src">Каждый луч идёт под углом φ к оси трубы. По потоку ультразвук приходит раньше: tAB = L / (C0 + V·cosφ), против потока позже: tBA = L / (C0 − V·cosφ). Скорость Vm = Gk × (tBA − tAB) / (tAB × tBA) — ${esc(s.formula.src)}. Расход Q = Vm × площадь сечения.</p>
        <p class="src">На модели импульс бежит по лучу туда (голубой) и обратно (жёлтый); разница скоростей увеличена для наглядности. Разница времён в жизни — наносекунды.</p>
      </details>
      <details class="panel"><summary>Настройка</summary>
        <div class="grid2">
          <div class="f"><label for="qmax">Qмакс, 20 мА, м³/ч</label><input class="num" id="qmax" type="number" step="any" inputmode="decimal" value="${st.qmax}"></div>
          <div class="f"><label for="c0">Скорость звука C0, м/с</label><input class="num" id="c0" type="number" step="any" inputmode="decimal" value="${st.c0}"></div>
        </div>
        ${src('Qмакс', s.qmax.src)}${src('C0', s.c0.src)}
        ${slider('tau', 'Постоянная времени', 0, 10, 0.1, st.tau)}${src('Постоянная времени', s.tau.src)}
      </details>`;
    $('v').addEventListener('input', e => { st.v = num(e.target.value); });
    $('tau').addEventListener('input', e => { st.tau = num(e.target.value); });
    $('qmax').addEventListener('change', e => { const v = num(e.target.value); if (v > 0) st.qmax = v; });
    $('c0').addEventListener('change', e => { const v = num(e.target.value); if (v > 100) st.c0 = v; });
    return {
      st,
      step: (dt, vals) => sim.step(st, dt, vals),
      render(r) {
        setText('vV', `${fmt(st.v, 1)} м/с`); setText('tauV', `${fmt(st.tau, 1)} с`);
        setText('kQ', `${fmt(r.Q, 1)} м³/ч`); setText('gI', `${fmt(r.I, 2)} мА`); setText('kVm', `${fmt(r.vm, 2)} м/с`);
        setText('kSt', r.state === 'alarm' ? 'ошибка' : r.state === 'warn' ? 'внимание' : r.state === 'range' ? 'выше шкалы' : 'норма');
        const b = r.beams[Math.floor(r.beams.length / 2)]; setText('kAB', `${fmt(b.tAB * 1e6, 3)} мкс`); setText('kBA', `${fmt(b.tBA * 1e6, 3)} мкс`); setText('kDt', `${fmt(b.dt * 1e9, 1)} нс`);
        setText('kCh', r.beams.map((x, i) => `${i + 1}:${x.on ? '✓' : '✕'}`).join(' '));
        paintNotes(r);
      },
      view: r => ({ flow: Math.max(-1.2, Math.min(1.2, st.v / 6)), beams: r.beams.map(b => ({ on: b.on, k: b.k })), empty: st.faults.has('empty') }),
      readout: r => ({ main: `${fmt(r.I, 2)} мА`, sub: `${fmt(r.Q, 1)} м³/ч${r.msg ? ' · ' + r.msg : ''}`, alarm: r.state === 'alarm', warn: r.state === 'warn' || r.state === 'range' }),
      // три строки, как у конвертора с трёхстрочным дисплеем: значение, единицы, маркер ▼ под «расход»; лишние строки отрежет просмотр по числу строк дисплея
      lcd: r => `${fmt(r.Q, 1)}\nм³/ч${r.msg ? ' ' + r.msg.slice(0, 10) : ''}\n▼`
    };
  }

  if (tpl.sim === 'vihr') {
    const st = vihrDefaults(dev), sim = vihrSim(dev);
    const meds = Object.keys(s.ranges).map(k => `<button type="button" data-m="${k}">${{ liq: 'Жидкость', gas: 'Газ', steam: 'Пар' }[k]} ${nb(`${fmt(s.ranges[k][0], 1)}–${fmt(s.ranges[k][1])} м/с`)}</button>`).join('');
    const vTop = m => +((s.ranges[m] || s.ranges.liq || Object.values(s.ranges)[0])[1] * 1.2).toFixed(1);   // ползунок — по диапазону выбранной среды
    el.innerHTML = `<div class="lab">Среда</div><div class="seg" id="segMed">${meds}</div><div style="margin-bottom:10px">${/^диапазоны скорости/i.test(s.rangeSrc || '') ? src(s.rangeSrc.charAt(0).toUpperCase() + s.rangeSrc.slice(1)) : src('Диапазоны скорости', s.rangeSrc)}</div>`
      + slider('v', 'Скорость потока', 0, vTop(st.medium), 0.1, st.v.toFixed(1))
      + kv([['kF', 'Частота вихрей f'], ['kQ', 'Расход'], ['gI', 'Ток'], ['kK', 'K, имп/л']])
      + `<div id="notesG"></div>
      <details class="panel" open><summary>Как это работает</summary>
        <p class="src">Вихри срываются поочерёдно с двух сторон тела обтекания — вихревая дорожка Кармана. Частота f = St × v / d: пропорциональна скорости, обратно пропорциональна ширине тела обтекания d; от плотности и вязкости не зависит. Пульсации давления воспринимает пьезозонд, импульсы → 4–20 мА. Коэффициент прибора K = N / Q — ${esc(s.principle.src)}.</p>
        <p class="src">Число Струхаля St = ${fmt(s.St.v, 2)} — ${esc(s.St.src)}. Ширина тела обтекания — размер «dт» во вкладке «Размеры».</p>
      </details>
      <details class="panel"><summary>Настройка</summary>${slider('tau', 'Демпфирование', 0, 10, 0.1, st.tau)}${src('Демпфирование', s.tau.src)}</details>`;
    const paint = () => el.querySelectorAll('#segMed button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === st.medium));
    $('segMed').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; st.medium = b.dataset.m; paint();
      const r = s.ranges[st.medium], sl = $('v'); sl.max = vTop(st.medium);
      if (r && (st.v < r[0] || st.v > r[1])) { st.v = +((r[0] + r[1]) / 2).toFixed(1); sl.value = st.v; }   // скорость — в середину диапазона среды
    });
    paint();
    $('v').addEventListener('input', e => { st.v = num(e.target.value); });
    $('tau').addEventListener('input', e => { st.tau = num(e.target.value); });
    return {
      st,
      step: (dt, vals) => sim.step(st, dt, vals),
      render(r) {
        setText('vV', `${fmt(st.v, 1)} м/с`); setText('tauV', `${fmt(st.tau, 1)} с`);
        setText('kF', `${fmt(r.fSeen, 1)} Гц`); setText('kQ', `${fmt(r.Q, 2)} м³/ч`); setText('gI', `${fmt(r.I, 2)} мА`); setText('kK', fmt(r.K, 3));
        paintNotes(r);
      },
      view: r => ({ flow: Math.min(1.2, st.v / vTop(st.medium) * 1.2), vortexF: st.v > 0.05 ? 0.4 + 2.2 * Math.min(1, st.v / (s.ranges[st.medium] || s.ranges.liq)[1]) : 0 }),
      readout: r => ({ main: `${fmt(r.I, 2)} мА`, sub: `${fmt(r.Q, 2)} м³/ч · ${fmt(r.fSeen, 0)} Гц`, alarm: false, warn: r.state === 'warn' }),
      lcd: r => `${fmt(r.Q, 2)}\nм³/ч  ${fmt(r.fSeen, 0)} Гц`
    };
  }

  if (tpl.sim === 'termo') {
    const st = termoDefaults(dev), sim = termoSim(dev), vmax = (s && s.vmax && s.vmax.v) || 40;
    const gases = Object.entries(GASES).map(([k, g]) => `<button type="button" data-g="${k}">${esc(g.name)}</button>`).join('');
    el.innerHTML = `<div class="lab">Газ</div><div class="seg" id="segGas">${gases}</div><p class="src">Плотность при нормальных условиях — справочная, не из документа.</p>`
      + slider('v', 'Скорость газа', 0, Math.max(10, vmax * 1.2), 0.1, st.v)
      + kv([['kQm', 'Массовый расход'], ['gI', 'Ток'], ['kQn', 'Приведённый объёмный'], ['kP', 'Мощность нагрева']])
      + `<div id="notesG"></div>
      <details class="panel" open><summary>Как это работает</summary>
        <p class="src">${esc((s && s.principle && s.principle.src) || 'Принцип в документе не найден — не проверено')}.</p>
        <p class="src">Типовое устройство, в РЭ не описано: в потоке два термометра сопротивления. Один меряет температуру газа, второй подогревается и держится на ΔT теплее. Газ уносит тепло — чем больше молекул проходит мимо в секунду (массовый расход), тем больше мощность нагрева: P = (a + b·√(ρ·v))·ΔT. Поэтому прибор меряет массовый расход сразу, без поправки на давление и температуру. На модели нагреваемый термометр светится сильнее при большей мощности.</p>
        <p class="src">Ток 4–20 мА — по шкале 0…Qmax при ${fmt(vmax, 0)} м/с (${esc((s && s.vmax && s.vmax.src) || 'не проверено')}).</p>
      </details>
      <details class="panel"><summary>Настройка</summary>${slider('tau', 'Демпфирование', 0, 10, 0.1, st.tau)}</details>`;
    const paint = () => el.querySelectorAll('#segGas button').forEach(b => b.setAttribute('aria-pressed', b.dataset.g === st.gas));
    $('segGas').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.gas = b.dataset.g; paint(); });
    paint();
    $('v').addEventListener('input', e => { st.v = num(e.target.value); });
    $('tau').addEventListener('input', e => { st.tau = num(e.target.value); });
    return {
      st,
      step: (dt, vals) => sim.step(st, dt, vals),
      render(r) {
        setText('vV', `${fmt(st.v, 1)} м/с`); setText('tauV', `${fmt(st.tau, 1)} с`);
        setText('kQm', `${fmt(r.Qm, 1)} кг/ч`); setText('kQn', `${fmt(r.Qn, 1)} нм³/ч`); setText('gI', `${fmt(r.I, 2)} мА`); setText('kP', `${fmt(r.Pseen, 2)} Вт`);
        paintNotes(r);
      },
      view: r => ({ flow: Math.min(1.2, st.v / vmax * 1.2), heat: Math.min(1, (r.Pseen - 1.2) / 6) }),
      readout: r => ({ main: `${fmt(r.I, 2)} мА`, sub: `${fmt(r.Qm, 1)} кг/ч · ${fmt(r.Qn, 1)} нм³/ч`, alarm: r.state === 'alarm', warn: r.state === 'warn' }),
      lcd: r => `${fmt(r.Qm, 1)}\nкг/ч\n${fmt(r.Qn, 1)} нм³/ч\n${fmt(st.v, 1)} м/с`
    };
  }

  // газоанализатор
  const st = gazDefaults(dev), sim = gazSim(dev), u = s.range.unit;
  el.innerHTML = slider('c', `Газ у прибора, ${esc(u)}`, 0, s.range.hi * 1.15, s.range.hi / 200, 0)
    + kv([['kIn', 'У сенсора'], ['kRd', 'Показание'], ['gI', 'Ток'], ['kAl', 'Пороги']])
    + `<div id="kvIr"></div><div id="notesG"></div>
    <details class="panel" open><summary>Как это работает</summary><div id="howG"></div>
      <p class="src">Газ попадает к сенсору сам — диффузией через насадку и фильтр, поэтому показание догоняет концентрацию с задержкой: время установления T0,9 — <span id="t90"></span>.</p>
    </details>
    <details class="panel"><summary>Откуда числа</summary>
      ${src(`Диапазон 0…${fmt(s.range.hi)} ${u}`, s.range.src)}
      ${s.alarms.map(a => src(`${a.name}: ${fmt(a.v)} ${u}`, a.src)).join('')}
      ${src(`Нет связи с сенсором: ${fmt(s.currents.nosensor.v, 1)} мА`, s.currents.nosensor.src)}
      ${src(`Выше диапазона: ${fmt(s.currents.over.v, 1)} мА`, s.currents.over.src)}
    </details>`;
  const HOW = [
    'ИК-сенсор: газ в кювете поглощает инфракрасный свет. Свет источника проходит через газ, отражается стенками кюветы и падает на двухэлементный детектор: измерительный канал слабеет с концентрацией, опорный — нет; концентрацию считают по их отношению (РЭ Polytron 8200/8310, с. 6).',
    'Термокаталитический сенсор: горючий газ каталитически сгорает на нагретом пеллисторе, теплота реакции меняет его сопротивление пропорционально концентрации; компенсирующий элемент во втором плече моста Уитстона убирает влияние температуры и влажности. Кислорода нужно больше 12 об. % (РЭ Polytron 8200/8310, с. 6).',
    'Электрохимический сенсор: газ реагирует на электродах в электролите, ток реакции пропорционален концентрации. Устройство в РЭ не описано — типовое.',
    'Фотоионизационный сенсор (ФИД): ультрафиолет лампы ионизирует молекулы газа, ионы собираются электродами. Устройство в РЭ не описано — типовое; лампу и электроды чистят при падении чувствительности (РЭ АТОМ).'
  ];
  $('c').addEventListener('input', e => { st.c = num(e.target.value); });
  let lastSensor = -1;
  return {
    st,
    step: (dt, vals) => { const r = sim.step(st, dt, vals); r.sensor = Math.round(vals.sensor ?? 0); return r; },
    render(r) {
      if (r.sensor !== lastSensor) { lastSensor = r.sensor; $('howG').innerHTML = `<p class="src">${esc(HOW[r.sensor] || HOW[0])}</p>`; }
      const t = s.t90[r.sensor] || s.t90.def;
      setText('t90', `${fmt(r.t90)} с (${t.src})`);
      setText('cV', `${fmt(st.c, 1)} ${u}`);
      setText('kIn', `${fmt(r.cin, 1)} ${u}`); setText('kRd', r.reading === null ? r.mode : `${fmt(r.reading, 1)} ${u}`);
      setText('gI', `${fmt(r.I, 2)} мА`); setText('kAl', s.alarms.length ? r.al.map(a => `${a.short}${a.on ? ' ●' : ' ○'}`).join('  ') : 'нет данных');
      const ir = r.sensor === 0 ? `<div class="kv"><div><small>Измерительный канал</small><b>${fmt(r.meas * 100)} %</b></div><div><small>Опорный канал</small><b>${fmt(r.ref * 100)} %</b></div></div>` : '';
      if ($('kvIr').innerHTML !== ir) $('kvIr').innerHTML = ir;
      paintNotes(r);
    },
    view: r => ({ gasOut: st.c / s.range.hi, gasIn: r.cin / s.range.hi, ir: r.meas / (r.ref || 1), heat: r.heat, clog: st.faults.has('filter') ? 0.85 : 0, dirty: st.faults.has('dirty'), lampOff: st.faults.has('nosensor') }),
    readout: r => ({ main: `${fmt(r.I, 2)} мА`, sub: r.reading === null ? r.mode : `${fmt(r.reading, 1)} ${u}${r.al.some(a => a.on) ? ' · ' + r.al.filter(a => a.on).map(a => a.name).join(', ') : ''}`, alarm: r.state === 'alarm', warn: r.state === 'warn' }),
    lcd: r => r.reading === null ? `ОБРЫВ\nдатчика` : `${fmt(r.reading, 1)}\n${u}`
  };
}
