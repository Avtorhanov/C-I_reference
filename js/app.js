/* ТОиР-справочник — каталог.
 * Данные берутся из data/catalog.json. Файлы открываются по ссылке (Яндекс Диск).
 */
(function () {
  'use strict';

  var ALL = '';
  var state = { items: [], q: '', type: ALL, country: ALL, format: ALL, sort: 'name' };

  var el = {
    q: document.getElementById('q'),
    type: document.getElementById('f-type'),
    country: document.getElementById('f-country'),
    format: document.getElementById('f-format'),
    sort: document.getElementById('sort'),
    list: document.getElementById('list'),
    count: document.getElementById('count'),
    reset: document.getElementById('reset'),
    offline: document.getElementById('offline'),
    tpl: document.getElementById('card-tpl')
  };

  /* ---------- Утилиты ---------- */

  // Нормализация для поиска: регистр, ё→е, лишние знаки.
  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  function formatsOf(item) {
    return (item.files || []).map(function (f) { return String(f.format || '').toUpperCase(); })
      .filter(Boolean);
  }

  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T00:00:00');
    if (isNaN(d)) return iso;
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  /* ---------- Подготовка данных ---------- */

  function prepare(items) {
    return items.map(function (it) {
      var files = (it.files || []).map(function (f) { return [f.title, f.format].join(' '); }).join(' ');
      it._hay = norm([it.name, it.type, it.manufacturer, it.country, it.description,
        (it.tags || []).join(' '), files].join(' '));
      it._formats = formatsOf(it);
      return it;
    });
  }

  function fillSelect(select, label, values) {
    var current = select.value;
    select.textContent = '';
    var first = document.createElement('option');
    first.value = ALL;
    first.textContent = label;
    select.appendChild(first);
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v.value;
      o.textContent = v.value + ' (' + v.count + ')';
      select.appendChild(o);
    });
    select.value = current;
  }

  function countBy(items, getter) {
    var map = {};
    items.forEach(function (it) {
      var vals = getter(it);
      if (!Array.isArray(vals)) vals = [vals];
      // один и тот же формат в карточке считаем один раз
      vals.filter(function (v, i) { return v && vals.indexOf(v) === i; })
        .forEach(function (v) { map[v] = (map[v] || 0) + 1; });
    });
    return Object.keys(map).sort(function (a, b) { return a.localeCompare(b, 'ru'); })
      .map(function (k) { return { value: k, count: map[k] }; });
  }

  function buildFilters() {
    fillSelect(el.type, 'Все типы', countBy(state.items, function (i) { return i.type; }));
    fillSelect(el.country, 'Все страны', countBy(state.items, function (i) { return i.country; }));
    fillSelect(el.format, 'Все форматы', countBy(state.items, function (i) { return i._formats; }));
  }

  /* ---------- Фильтр, поиск, сортировка ---------- */

  function apply() {
    var words = norm(state.q).split(' ').filter(Boolean);
    var res = state.items.filter(function (it) {
      if (state.type && it.type !== state.type) return false;
      if (state.country && it.country !== state.country) return false;
      if (state.format && it._formats.indexOf(state.format) === -1) return false;
      for (var i = 0; i < words.length; i++) {
        if (it._hay.indexOf(words[i]) === -1) return false;
      }
      return true;
    });

    var byName = function (a, b) { return String(a.name).localeCompare(String(b.name), 'ru'); };
    var sorters = {
      'name': byName,
      'name-desc': function (a, b) { return byName(b, a); },
      'added-new': function (a, b) { return String(b.added || '').localeCompare(String(a.added || '')) || byName(a, b); },
      'added-old': function (a, b) { return String(a.added || '').localeCompare(String(b.added || '')) || byName(a, b); },
      'manufacturer': function (a, b) {
        return String(a.manufacturer || '').localeCompare(String(b.manufacturer || ''), 'ru') || byName(a, b);
      }
    };
    res.sort(sorters[state.sort] || byName);
    return { res: res, words: words };
  }

  /* ---------- Отрисовка ---------- */

  // Подсветка найденных слов без innerHTML (безопасно для пользовательских данных).
  function setHighlighted(node, text, words) {
    node.textContent = '';
    text = String(text || '');
    if (!words.length) { node.textContent = text; return; }
    var lower = text.toLowerCase().replace(/ё/g, 'е');
    var ranges = [];
    words.forEach(function (w) {
      var from = 0, idx;
      while ((idx = lower.indexOf(w, from)) !== -1) { ranges.push([idx, idx + w.length]); from = idx + w.length; }
    });
    if (!ranges.length) { node.textContent = text; return; }
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [ranges[0]];
    for (var i = 1; i < ranges.length; i++) {
      var last = merged[merged.length - 1];
      if (ranges[i][0] <= last[1]) last[1] = Math.max(last[1], ranges[i][1]);
      else merged.push(ranges[i]);
    }
    var pos = 0;
    merged.forEach(function (r) {
      if (r[0] > pos) node.appendChild(document.createTextNode(text.slice(pos, r[0])));
      var m = document.createElement('mark');
      m.textContent = text.slice(r[0], r[1]);
      node.appendChild(m);
      pos = r[1];
    });
    if (pos < text.length) node.appendChild(document.createTextNode(text.slice(pos)));
  }

  function renderFile(f) {
    var li = document.createElement('li');
    var hasUrl = /^https?:\/\//i.test(f.url || '');
    var box = document.createElement(hasUrl ? 'a' : 'div');
    box.className = 'file' + (hasUrl ? '' : ' file--none');
    if (hasUrl) { box.href = f.url; box.target = '_blank'; box.rel = 'noopener'; }

    var fmt = document.createElement('span');
    fmt.className = 'file__fmt';
    fmt.textContent = String(f.format || '?').toUpperCase();
    var title = document.createElement('span');
    title.className = 'file__title';
    title.textContent = (f.title || 'Файл') + (hasUrl ? '' : ' — ссылка не добавлена');
    box.appendChild(fmt);
    box.appendChild(title);
    if (f.size) {
      var size = document.createElement('span');
      size.className = 'file__size';
      size.textContent = f.size;
      box.appendChild(size);
    }
    li.appendChild(box);
    return li;
  }

  function render() {
    var out = apply();
    var res = out.res, words = out.words;
    el.list.textContent = '';

    if (!res.length) {
      var p = document.createElement('p');
      p.className = 'empty';
      p.textContent = state.items.length ? 'Ничего не найдено. Измените запрос или сбросьте фильтры.' : 'Каталог пока пуст.';
      el.list.appendChild(p);
    }

    var frag = document.createDocumentFragment();
    res.forEach(function (it) {
      var card = el.tpl.content.firstElementChild.cloneNode(true);
      setHighlighted(card.querySelector('.card__name'), it.name, words);
      var meta = card.querySelector('.card__meta');
      if (it.type) {
        var chip = document.createElement('span');
        chip.className = 'chip';
        setHighlighted(chip, it.type, words);
        meta.appendChild(chip);
      }
      var origin = [it.manufacturer, it.country].filter(Boolean).join(', ');
      if (origin) {
        var span = document.createElement('span');
        setHighlighted(span, origin, words);
        meta.appendChild(span);
      }
      if (!meta.children.length) meta.remove();
      var desc = card.querySelector('.card__desc');
      if (it.description) setHighlighted(desc, it.description, words); else desc.remove();
      var files = card.querySelector('.card__files');
      (it.files || []).forEach(function (f) { files.appendChild(renderFile(f)); });
      if (!files.children.length) files.remove();
      var added = card.querySelector('.card__added');
      if (it.added) added.textContent = 'Добавлено: ' + fmtDate(it.added); else added.remove();
      frag.appendChild(card);
    });
    el.list.appendChild(frag);

    var n = res.length;
    el.count.textContent = 'Найдено ';
    var num = document.createElement('span');
    num.className = 'readout';
    num.textContent = n;
    el.count.appendChild(num);
    el.count.appendChild(document.createTextNode(
      ' ' + (n !== state.items.length ? 'из ' + state.items.length : plural(n, 'запись', 'записи', 'записей'))));

    var active = state.q || state.type || state.country || state.format;
    el.reset.hidden = !active;
    [el.type, el.country, el.format].forEach(function (s) { s.classList.toggle('is-active', !!s.value); });
  }

  /* ---------- События ---------- */

  var timer;
  el.q.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(function () { state.q = el.q.value; render(); }, 120);
  });
  el.type.addEventListener('change', function () { state.type = el.type.value; render(); });
  el.country.addEventListener('change', function () { state.country = el.country.value; render(); });
  el.format.addEventListener('change', function () { state.format = el.format.value; render(); });
  el.sort.addEventListener('change', function () { state.sort = el.sort.value; render(); });
  el.reset.addEventListener('click', function () {
    state.q = state.type = state.country = state.format = ALL;
    el.q.value = '';
    el.type.value = el.country.value = el.format.value = ALL;
    render();
  });

  /* ---------- Тема: navy / светлая ---------- */

  var themeBtn = document.getElementById('theme');
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  function currentTheme() {
    var t = document.documentElement.dataset.theme;
    if (t) return t;
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  function syncThemeColor() {
    themeMeta.setAttribute('content', currentTheme() === 'light' ? '#ffffff' : '#0f2445');
  }
  themeBtn.addEventListener('click', function () {
    var next = currentTheme() === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) { /* без сохранения */ }
    syncThemeColor();
  });
  syncThemeColor();

  function updateOnline() { el.offline.hidden = navigator.onLine; }
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);
  updateOnline();

  /* ---------- Загрузка ---------- */

  fetch('data/catalog.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (data) {
      state.items = prepare(Array.isArray(data) ? data : (data.items || []));
      buildFilters();
      render();
    })
    .catch(function (err) {
      el.list.textContent = '';
      var p = document.createElement('p');
      p.className = 'empty';
      p.textContent = 'Не удалось загрузить каталог (' + err.message + '). Проверьте интернет и обновите страницу.';
      el.list.appendChild(p);
    });

  // Офлайн-режим: кэш приложения и каталога.
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* без офлайна, но работает */ });
    });
  }
})();
