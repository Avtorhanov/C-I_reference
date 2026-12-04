/* ТОиР-справочник · офлайн-поиск по документам и заметкам.
   Работает без интернета и без зависимостей:
   - русский стеммер (Snowball) + «семейная» основа: переключить / переключение / переключатель → «переключ»;
   - документ режется на фрагменты по заголовкам (4.5 …, 【…】), иначе по страницам; колонтитулы и оглавление убираются;
   - индекс хранит и слово, и основу; запрос ищется по началу основы;
   - синонимы — общий словарь движка (строка: «вольтаж = напряжение = V»);
   - порядок выдачи: сколько слов запроса совпало → стоят ли рядом → BM25 (заголовок ×2).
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
  const DERIV = W('ировани ирова овани ова ени ани ен ан ател тел').sort((a, b) => b.length - a.length);
  const STOP = new Set(W('как где что чтобы для на в во и или с со по к ко от до из у о об при это этот эта эти не ли же бы а но ' +
    'мне я можно нужно надо сделать какой какая какие каким который то там тут еще почему зачем сколько'));

  const FAULT = new Set(W('не нет почему ошибка ошибку сбой неисправность неисправен поломка'));   // вопрос про неисправность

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
  function family(word) {
    const s = stem(word);
    for (const d of DERIV) if (s.endsWith(d) && s.length - d.length >= 4) return s.slice(0, -d.length);
    return /[ая]$/.test(s) && s.length >= 5 ? s.slice(0, -1) : s;   // включа(ется) → включ(ение)
  }
  const TOK = /\p{L}+|\p{N}+/gu;
  function tokenize(text) {
    const out = []; let m; TOK.lastIndex = 0;
    while ((m = TOK.exec(text))) out.push({ t: m[0].toLowerCase().replace(/ё/g, 'е'), s: m.index, e: m.index + m[0].length });
    return out;
  }

  /* ---------- документ → фрагменты ---------- */
  const HEAD = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+([A-ZА-ЯЁ][^.!?:;,]{1,70})$/u;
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
    const open = (title, sub) => { if (cur && cur.lines.length) parts.push(cur); cur = { title, sub, lines: [] }; };
    pages.forEach((ls, i) => {
      for (const l of ls) {
        const h = HEAD.exec(l);
        if (h) { open(h[1] + ' ' + h[2].trim(), ''); heads++; continue; }
        const s = SUB.exec(l);
        if (s && cur && cur.lines.length) open(cur.title, s[1].trim());
        if (!cur) open('', '');
        cur.lines.push({ p: i + 1, l });
      }
    });
    if (cur && cur.lines.length) parts.push(cur);
    const src = heads || pages.length < 2 ? parts
      : pages.map((ls, i) => ({ title: 'Страница ' + (i + 1), sub: '', lines: ls.map(l => ({ p: i + 1, l })) })).filter(c => c.lines.length);
    const res = [];
    for (const c of src) {
      const total = c.lines.reduce((a, x) => a + x.l.length + 1, 0);
      let buf = [], size = 0;
      const push = () => { if (buf.length) res.push({ title: c.title, sub: c.sub, pages: [...new Set(buf.map(x => x.p))], text: joinLines(buf.map(x => x.l)) }); buf = []; size = 0; };
      for (const x of c.lines) { buf.push(x); size += x.l.length + 1; if (total > MAX_CHUNK && size >= PART) push(); }
      push();
    }
    return res;
  }

  /* ---------- словарь синонимов по умолчанию ---------- */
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
    'заряжать = зарядка = заряд'
  ].join('\n');

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function close(A, B, d) { for (const x of A) for (const y of B) if (Math.abs(x - y) <= d) return true; return false; }

  /* ---------- движок ---------- */
  class Engine {
    constructor() { this.docs = new Map(); this.dirty = true; this.setSynonyms(DEFAULT_SYNONYMS); }
    addDoc(doc) { this.docs.set(doc.id, doc); this.dirty = true; }
    removeDoc(id) { this.docs.delete(id); this.dirty = true; }
    setSynonyms(text) {
      this.syn = String(text || '').split(/\r?\n/)
        .map(line => line.split('=').map(m => tokenize(m).map(x => x.t)).filter(m => m.length))
        .filter(set => set.length > 1)
        .map(set => ({
          singles: set.filter(m => m.length === 1).map(m => family(m[0])),
          multis: set.filter(m => m.length > 1).map(m => m.map(family)),
          longest: set.filter(m => m.length > 1).map(m => m.reduce((a, b) => (b.length > a.length ? b : a))).filter(w => w.length >= 4).map(family)
        }));
    }
    build() {
      this.chunks = [];
      for (const d of this.docs.values()) {
        // «подпись» документа: имя + начало первой страницы (там обычно производитель и модель) — ищется во всех его фрагментах
        const label = d.name + (d.kind === 'pdf' ? ' ' + String((d.pages || [])[0] || '').replace(/\s+/g, ' ').slice(0, 160) : '');
        for (const c of chunkDocument(d)) { c.docId = d.id; c.docName = d.name; c.label = label; c.kind = d.kind; this.chunks.push(c); }
      }
      const post = new Map(), sum = [0, 0];
      this.lens = [[], []];
      this.chunks.forEach((c, ci) => {
        c.toks = [];
        [[c.label, c.title, c.sub].join(' '), c.text].forEach((txt, f) => {
          const toks = tokenize(txt); c.toks[f] = toks; this.lens[f][ci] = toks.length; sum[f] += toks.length;
          toks.forEach((tk, pos) => {
            const st = stem(tk.t);
            for (const term of st === tk.t ? [tk.t] : [tk.t, st]) { let a = post.get(term); if (!a) post.set(term, (a = [])); a.push(ci, f, pos); }
          });
        });
      });
      this.avg = sum.map(s => s / Math.max(1, this.chunks.length));
      this.post = post; this.terms = [...post.keys()].sort(); this.dirty = false;
    }
    stats() { if (this.dirty) this.build(); return { docs: this.docs.size, chunks: this.chunks.length, terms: this.terms.length }; }
    chunksOf(id) { if (this.dirty) this.build(); return this.chunks.filter(c => c.docId === id).length; }
    lookup(alt) {
      const res = new Map();
      const add = a => { for (let i = 0; i < a.length; i += 3) { let e = res.get(a[i]); if (!e) res.set(a[i], (e = [new Set(), new Set()])); e[a[i + 1]].add(a[i + 2]); } };
      if (alt.length <= 2) { const a = this.post.get(alt); if (a) add(a); return res; }
      let lo = 0, hi = this.terms.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (this.terms[m] < alt) lo = m + 1; else hi = m; }
      for (let i = lo; i < this.terms.length && this.terms[i].startsWith(alt); i++) add(this.post.get(this.terms[i]));
      return res;
    }
    groups(q) {
      const raw = tokenize(q).map(x => x.t), fam = raw.map(family);
      const gs = [];
      raw.forEach((t, i) => { if (!STOP.has(t) && !gs.some(g => g.alts[0] === fam[i])) gs.push({ word: t, alts: [fam[i]] }); });
      if (raw.some(t => FAULT.has(t))) gs.push({ word: 'неисправность', alts: ['неисправн', 'устранен', 'ошибк', 'сбо', 'отсутств'] });
      const base = gs.slice();
      for (const set of this.syn) {
        for (const g of base) if (set.singles.includes(g.alts[0])) for (const a of set.singles.concat(set.longest)) if (!g.alts.includes(a)) g.alts.push(a);
        for (const m of set.multis) {
          const at = fam.findIndex((_, i) => m.every((x, j) => fam[i + j] === x));
          if (at >= 0 && set.singles.length) gs.push({ word: raw.slice(at, at + m.length).join(' '), alts: set.singles.slice() });
        }
      }
      const seen = new Set();
      return gs.filter(g => { const k = g.alts.slice().sort().join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
    }
    search(q, limit = 10) {
      const t0 = Date.now();
      if (this.dirty) this.build();
      const gs = this.groups(q), N = this.chunks.length, k1 = 1.2, b = 0.75, WF = [2, 1];
      const cover = new Map(), score = new Map(), near = new Map(), hits = [];
      for (const g of gs) {
        const m = new Map();
        for (const a of g.alts) for (const [ci, e] of this.lookup(a)) {
          let x = m.get(ci); if (!x) m.set(ci, (x = [new Set(), new Set()]));
          e[0].forEach(p => x[0].add(p)); e[1].forEach(p => x[1].add(p));
        }
        hits.push(m);
        if (!m.size) continue;
        const idf = Math.log(1 + (N - m.size + 0.5) / (m.size + 0.5));
        for (const [ci, x] of m) {
          cover.set(ci, (cover.get(ci) || 0) + 1);
          let s = 0;
          for (let f = 0; f < 2; f++) { const tf = x[f].size; if (tf) s += WF[f] * idf * tf * (k1 + 1) / (tf + k1 * (1 - b + b * this.lens[f][ci] / (this.avg[f] || 1))); }
          score.set(ci, (score.get(ci) || 0) + s);
        }
      }
      for (let i = 0; i + 1 < hits.length; i++) for (const [ci, a] of hits[i]) {
        const c = hits[i + 1].get(ci);
        if (c && (close(a[0], c[0], 3) || close(a[1], c[1], 3))) near.set(ci, (near.get(ci) || 0) + 1);
      }
      const ranked = [...cover.keys()].sort((x, y) => cover.get(y) - cover.get(x) || (near.get(y) || 0) - (near.get(x) || 0) || score.get(y) - score.get(x));
      const results = ranked.slice(0, limit).map(ci => {
        const marks = new Set(); hits.forEach(m => { const x = m.get(ci); if (x) x[1].forEach(p => marks.add(p)); });
        return { chunk: this.chunks[ci], cover: cover.get(ci), of: gs.length, near: near.get(ci) || 0, score: score.get(ci), marks, snippet: this.snippet(this.chunks[ci], marks, hits, ci) };
      });
      return { groups: gs, total: ranked.length, results, ms: Date.now() - t0 };
    }
    snippet(c, marks, hits, ci, width = 30) {
      const toks = c.toks[1];
      if (!toks.length) return esc(c.text.slice(0, 200));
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
      const toks = c.toks[1]; let html = '', cur = from;
      toks.forEach((tk, p) => { if (marks.has(p) && tk.s >= from && tk.e <= to) { html += esc(c.text.slice(cur, tk.s)) + '<mark>' + esc(c.text.slice(tk.s, tk.e)) + '</mark>'; cur = tk.e; } });
      return html + esc(c.text.slice(cur, to));
    }
  }

  return { stem, family, tokenize, chunkDocument, Engine, DEFAULT_SYNONYMS, esc };
});
