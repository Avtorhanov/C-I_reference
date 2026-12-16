/* 3D-модель по документу: хватает ли в документе данных, чтобы построить модель прибора на телефоне без сети.
 * Модель строится по шаблону формы (js/model3d/shablony/*.json) — здесь только решение «какой шаблон подходит»
 * и выборка чисел из текста документа со страницами. Чего в тексте нет, остаётся значением шаблона с пометкой
 * «не проверено» — ничего не досочиняется.
 * Сейчас шаблон один — датчик разности давлений копланарный (pdt-koplanarnyj). Новый шаблон = новая запись в TEMPLATES.
 * Готовые модели: встроенные (BUILTIN, файлы js/model3d/pribory/*.json) и созданные по документам — localStorage
 * «toir-3d-modeli» (массив описаний приборов в том же виде, что и файлы pribory). 3d.html?model=<id> открывает созданную.
 * Файл: js/model3d/analiz.js (обычный скрипт: window.Model3D). */
(function () {
  'use strict';
  const KEY = 'toir-3d-modeli';
  const BUILTIN = [{ id: 'rosemount-3051cd', name: 'Rosemount 3051CD', device: 'Rosemount 3051', kind: 'Датчик разности давлений', template: 'pdt-koplanarnyj', builtin: true }];

  const TEMPLATES = [{
    id: 'pdt-koplanarnyj', kind: 'Датчик разности давлений',
    // признаки: разность или перепад давлений, DP, модели с «CD», «ДД»
    sure: /разност[иьей]\s+давлени|перепад[a-zа-яё0-9_]*\s+давлени|дифференциальн[a-zа-яё0-9_]*\s+давлени|differential\s+pressure|\d{3,4}\s?cd\b|\b3051\s?c?d\b|\b3051s?\s?_?cd|(?<![а-яё])дд(?![а-яё])|-дд(?![а-яё])|дифманометр|датчик[a-zа-яё0-9_]*\s+перепада/gi,
    hint: /\bdp\b|\bd\/p\b|импульсн[a-zа-яё0-9_]+\s+лини|клапанн[a-zа-яё0-9_]+\s+блок|сужающ[a-zа-яё0-9_]+\s+устройств|расходомер[a-zа-яё0-9_]*\s+переменного\s+перепада/gi
  }];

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

  function analyze(doc) {
    if (!doc || doc.kind === 'note') return null;
    const pages = pagesOf(doc), text = (doc.name + ' ' + (doc.device || '') + '\n' + pages.join('\n')).toLowerCase().replace(/ё/g, 'е');
    if (text.replace(/\s+/g, '').length < 40) return { ok: false, doc, why: 'в документе нет текста — распознайте сканы' };
    let best = null;
    for (const t of TEMPLATES) {
      const sure = (text.match(t.sure) || []).length, hint = (text.match(t.hint) || []).length;
      const nameHit = t.sure.test((doc.name + ' ' + (doc.device || '')).toLowerCase()); t.sure.lastIndex = 0;
      const score = sure * 2 + hint + (nameHit ? 6 : 0);
      if (!best || score > best.score) best = { t, score, sure, hint };
    }
    if (!best || best.score < 4 || !best.sure) return { ok: false, doc, why: 'нет шаблона формы для этого типа прибора (пока есть только датчик разности давлений)' };
    const found = extract(doc, pages);
    const ok = !!found.url;
    return { ok, doc, template: best.t.id, kind: best.t.kind, found, why: ok ? '' : 'тип прибора подходит, но в тексте не нашёлся верхний предел измерений — без него модель не посчитает сигнал' };
  }

  // числа из текста документа со страницами
  function extract(doc, pages) {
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
    return f;
  }

  // что нашлось — короткими строками для интерфейса
  function summary(a) {
    if (!a || !a.found) return [];
    const f = a.found, out = [];
    if (f.url) out.push(`ВПИ ${fmt(f.url.v)} ${f.url.unit}`);
    if (f.minSpan) out.push(`мин. шкала ${fmt(f.minSpan.v)} ${f.url.unit}`);
    if (f.supply) out.push(`питание ${fmt(f.supply.min)}–${fmt(f.supply.max)} В`);
    if (f.rload) out.push(`Rmax = ${fmt(f.rload.k)} × (U − ${fmt(f.rload.min)})`);
    if (f.alarm) out.push(`авария ${fmt(f.alarm.lo, 2)} / ${fmt(f.alarm.hi, 2)} мА`);
    if (f.damping) out.push(`демпфирование ${fmt(f.damping.min)}–${fmt(f.damping.max)} с`);
    if (f.conn) out.push(`присоединение ${f.conn.v}`);
    if (f.elec) out.push(`кабельный ввод ${f.elec.v}`);
    if (f.A) out.push(`межосевое ${fmt(f.A.v)} мм`);
    return out;
  }

  // описание прибора для 3d.html — в том же виде, что js/model3d/pribory/*.json
  function buildModel(a) {
    const d = a.doc, f = a.found, NV = 'не проверено — значение шаблона, в тексте документа не найдено';
    const unit = f.url.unit, url = f.url.v;
    const sup = f.supply || { min: 12, max: 36 };
    const k = f.rload ? f.rload.k : +(1000 / 23).toFixed(1);
    const ref = f.supply ? f.supply.src.split(':')[0] : 'не проверено';
    const alarmSets = f.alarm ? { doc: { name: f.alarm.namur ? 'NAMUR' : 'Из документа', lo: f.alarm.lo, hi: f.alarm.hi } } : { namur: { name: 'NAMUR NE 43', lo: 3.6, hi: 21 } };
    const name = (d.device || d.name).trim();
    const values = {};
    if (f.A) values.A = { v: f.A.v, src: f.A.src };
    if (f.conn) values.conn = { v: f.conn.v, src: f.conn.src };
    if (f.elec) values.elec = { v: f.elec.v, src: f.elec.src };
    return {
      id: 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name, device: d.device || d.name, maker: '', isa: 'PDT (предложение, в документе не указан)', template: a.template,
      card: '', doc: d.name, docId: d.id, created: Date.now(), user: true,
      about: `Создано в справочнике по документу «${d.name}». Числа сигнала — из текста документа со страницами (найдены автоматически — сверьте с документом); чего в тексте нет, то значение шаблона с пометкой «не проверено». Размеры — шаблона, пока не введены вами.`,
      values,
      signal: {
        unit,
        url: { v: url, src: f.url.src },
        minSpan: f.minSpan ? { v: f.minSpan.v, src: f.minSpan.src } : { v: +(url / 100).toPrecision(3), src: 'минимальная шкала 1 % ВПИ — ' + NV },
        lrv: { v: 0, src: 'настройка по умолчанию 4 мА = 0 — не проверено' },
        urv: { v: url, src: '20 мА = ВПИ — не проверено' },
        transfer: { v: 'lin', src: 'линейная или корень — выбираете вы' },
        damping: f.damping ? { v: Math.min(Math.max(f.damping.min, 0.5), f.damping.max), min: f.damping.min, max: f.damping.max, src: f.damping.src } : { v: 0.5, min: 0, max: 60, src: 'демпфирование 0,5 с — ' + NV },
        alarm: { src: f.alarm ? f.alarm.src : 'уровни NAMUR NE 43 — ' + NV, sets: alarmSets, set: Object.keys(alarmSets)[0], level: 'hi' },
        supply: { min: sup.min, max: sup.max, k, ref, hartMin: 250, src: `${f.supply ? 'питание ' + f.supply.src : 'питание 12–36 В — ' + NV}; ${f.rload ? 'Rmax — ' + f.rload.src : 'Rmax = (U − Umin) / 23 мА — не проверено'}; для HART не менее 250 Ом — не проверено` },
        saturation: { src: 'уровни насыщения — не проверено' },
        static: { src: 'предел статического давления — не проверено' }
      },
      faults: {}
    };
  }

  const store = {
    list() { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
    save(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch (e) { return false; } },
    get(id) { return store.list().find(m => m.id === id) || null; },
    add(m) { const l = store.list().filter(x => x.id !== m.id); l.push(m); return store.save(l); },
    remove(id) { store.save(store.list().filter(x => x.id !== id)); try { localStorage.removeItem('toir-3d-' + id); } catch (e) {} },
    byDoc(docId) { return store.list().find(m => m.docId === docId) || null }
  };

  window.Model3D = { BUILTIN, TEMPLATES, analyze, summary, buildModel, store, KEY };
})();
