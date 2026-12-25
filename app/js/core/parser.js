/* Tolerant question importer: JSON Lines, JSON arrays, code fences, stray text, pretty-printed objects. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'parser', ['util', 'config'], function (util, config) {
  'use strict';

  const FENCE = /^\s*```/;

  /** Depth of unclosed { } after scanning str, ignoring braces inside JSON strings. */
  function braceDepth(str) {
    let d = 0, inStr = false, escp = false;
    for (const ch of str) {
      if (inStr) { if (escp) escp = false; else if (ch === '\\') escp = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true; else if (ch === '{') d++; else if (ch === '}') d--;
    }
    return d;
  }

  /** Offsets of objects that sit directly inside the top-level array of `text`. */
  function arrayObjectStarts(text) {
    const out = [], stack = []; let inStr = false, escp = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inStr) { if (escp) escp = false; else if (ch === '\\') escp = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '[' || ch === '{') { if (ch === '{' && stack.length === 1 && stack[0] === '[') out.push(i); stack.push(ch); }
      else if (ch === ']' || ch === '}') stack.pop();
    }
    return out;
  }
  const lineAt = (text, off) => text.slice(0, off).split('\n').length;

  /** Find JSON objects in pasted text. Returns {records:[{line, value}], errors:[{line, reason}], ignored}. */
  function extract(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const cleaned = lines.map(l => (FENCE.test(l) ? '' : l)).join('\n');
    const records = [], errors = []; let ignored = 0;
    const t = cleaned.trim();

    const fromArray = (arrText, base) => {
      const v = JSON.parse(arrText);
      if (!Array.isArray(v)) return false;
      const starts = arrayObjectStarts(arrText); let k = 0;
      v.forEach((el, i) => {
        if (el && typeof el === 'object' && !Array.isArray(el)) records.push({ line: lineAt(cleaned, base + (starts[k++] || 0)), value: el });
        else errors.push({ line: lineAt(cleaned, base), reason: `Array item ${i + 1} is not a question object` });
      });
      return true;
    };

    // 1. The whole paste is one JSON value.
    if (t.startsWith('[') || t.startsWith('{')) {
      try {
        const base = cleaned.indexOf(t[0]);
        if (t.startsWith('[')) { if (fromArray(t, base)) return { records, errors, ignored }; }
        else { const v = JSON.parse(t); records.push({ line: lineAt(cleaned, base), value: v }); return { records, errors, ignored }; }
      } catch (e) { /* fall through */ }
    }
    // 2. A JSON array wrapped in other text.
    const a = cleaned.indexOf('['), b = cleaned.lastIndexOf(']');
    if (a >= 0 && b > a && /^\s*\{/.test(cleaned.slice(a + 1))) {
      try { const before = records.length; if (fromArray(cleaned.slice(a, b + 1), a) && records.length > before) return { records, errors, ignored }; } catch (e) { records.length = 0; errors.length = 0; }
    }
    // 3. JSON Lines, one object per line (pretty-printed objects spanning lines are joined).
    for (let i = 0; i < lines.length; i++) {
      let l = lines[i].trim();
      if (!l || FENCE.test(l) || l === '[' || l === ']' || l === '],' ) continue;
      l = l.replace(/^(?:\d+\s*[.)]\s*|[-*•]\s+)/, '');
      if (!l.startsWith('{')) { if (l.includes('{') && l.includes('}')) l = l.slice(l.indexOf('{')); else { ignored++; continue; } }
      const cut = s => { s = s.replace(/[,;]\s*$/, ''); const end = s.lastIndexOf('}'); return end > 0 ? s.slice(0, end + 1) : s; };
      try { records.push({ line: i + 1, value: JSON.parse(cut(l)) }); continue; } catch (e1) {
        if (braceDepth(l) > 0) { // maybe an object spread over several lines
          let joined = l, done = false;
          for (let j = i + 1; j < Math.min(lines.length, i + 80); j++) {
            if (FENCE.test(lines[j])) break;
            joined += '\n' + lines[j];
            if (braceDepth(joined) <= 0) { try { records.push({ line: i + 1, value: JSON.parse(cut(joined.trim())) }); i = j; done = true; } catch (e2) { /* broken */ } break; }
          }
          if (done) continue;
          errors.push({ line: i + 1, reason: 'Not valid JSON: the object is not closed (missing "}" or a quote)' });
        } else errors.push({ line: i + 1, reason: 'Not valid JSON: ' + shortJsonError(e1) });
      }
    }
    return { records, errors, ignored };
  }
  function shortJsonError(e) { return String(e && e.message || e).replace(/^JSON\.parse: /, '').replace(/ in JSON at position \d+.*$/, '').slice(0, 90); }

  // ---- record normalisation -------------------------------------------------
  const ALIAS = {
    q: ['q', 'question', 'stem', 'prompt'], ans: ['ans', 'answer', 'correct', 'key', 'correct_answer', 'correctanswer'],
    why: ['why', 'explanation', 'solution', 'working', 'rationale'], wrong: ['wrong', 'why_not', 'whynot', 'distractors'],
    keys: ['keys', 'keystrokes', 'calculator', 'ba2', 'baii'], los: ['los', 'objective', 'outcome'], diff: ['diff', 'difficulty'],
    module: ['module', 'mod', 'tag', 'lecture'], topic: ['topic'], id: ['id'], source: ['source'], note: ['note'],
    formulas: ['formulas', 'formula', 'fx']
  };
  /** Formula ids a question uses (see the Formulas tab): well-formed ids only, at most 6. */
  function formulaIds(v) {
    const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\s]+/) : [];
    return [...new Set(list.map(x => String(x).trim().toLowerCase()).filter(x => /^[a-z0-9][a-z0-9-]{0,39}$/.test(x)))].slice(0, 6);
  }
  function pick(o, names) { for (const n of names) if (o[n] != null && o[n] !== '') return o[n]; return undefined; }
  function lowerKeys(o) { const out = {}; for (const k of Object.keys(o)) out[k.trim().toLowerCase()] = o[k]; return out; }
  const OPT_PREFIX = /^\s*(?:\(\s*[abc]\s*\)|[abc]\s*[).:\]]|[abc]\s+[-–—]\s)\s*/i;
  function cleanOption(v) { return String(v).replace(OPT_PREFIX, '').trim(); }
  function letterOf(v, opts) {
    if (v == null) return null;
    const s = String(v).trim();
    for (const L of ['A', 'B', 'C']) if (opts[L] && util.norm(s) && util.norm(s) === util.norm(opts[L])) return L;
    const mt = s.match(/(?:^|[^a-z])([abc])(?![a-z])/i);
    return mt ? mt[1].toUpperCase() : null;
  }
  const DIFF = { warm: 'warm', 'warm-up': 'warm', warmup: 'warm', easy: 'warm', exam: 'exam', medium: 'exam', normal: 'exam', hard: 'hard', difficult: 'hard', challenging: 'hard' };

  /** Resolve a module code or name against the tree. With a topic, loose name matches and suggestions stay inside that topic. */
  function resolveModule(raw, tree, topic) {
    const s = String(raw == null ? '' : raw).trim(); if (!s) return null;
    const mods = config.modules(tree), near = topic ? mods.filter(x => x.topic === topic) : mods, low = s.toLowerCase(), ns = util.norm(s);
    let hit = mods.find(x => x.code.toLowerCase() === low);
    if (!hit) { const lead = s.match(/^((?:[a-z]+-)?[0-9][0-9a-z]*(?:\.[0-9a-z]+)+)/i); if (lead) hit = mods.find(x => x.code.toLowerCase() === lead[1].toLowerCase()); }
    if (!hit) hit = mods.find(x => util.norm(x.name) === ns || util.norm(x.code + ' ' + x.name) === ns);
    if (!hit) { const plain = t => util.norm(t.replace(/\([A-Z]{2,5}\)/g, '')), ps = plain(s); hit = mods.find(x => plain(x.name) === ps); }   // "(DCF)", "(ABS)" and the like are often left out
    if (!hit) { const inc = near.filter(x => ns.length > 3 && (util.norm(x.name).includes(ns) || ns.includes(util.norm(x.name)))); if (inc.length === 1) hit = inc[0]; }
    if (hit) return { code: hit.code };
    return { unknown: s, suggestion: suggestModule(s, near) };
  }
  function suggestModule(s, mods) {
    const codeLike = /^[0-9][0-9a-z]*(\.[0-9a-z]+)+$/i.test(s);
    let best = null, bestScore = -1;
    for (const x of mods) {
      let score;
      if (codeLike) {
        const a = s.toLowerCase().split('.'), b = x.code.toLowerCase().split('.');
        score = util.similarity(s, x.code);
        if (a.slice(0, -1).join('.') === b.slice(0, -1).join('.')) { score += 1; const na = parseFloat(a[a.length - 1]), nb = parseFloat(b[b.length - 1]); if (!isNaN(na) && !isNaN(nb)) score += 1 / (1 + Math.abs(na - nb)); }
      } else score = Math.max(util.similarity(util.norm(s), util.norm(x.name)), util.similarity(s, x.code));
      if (score > bestScore) { bestScore = score; best = x; }
    }
    return best && bestScore > 0.3 ? { code: best.code, name: best.name } : null;
  }

  function normalise(raw, ctx) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Not a question object' };
    const o = lowerKeys(raw);
    const opts = {};
    const options = o.options || o.choices;
    for (const L of ['A', 'B', 'C']) {
      let v = o[L.toLowerCase()];
      if (v == null && options) v = Array.isArray(options) ? options['ABC'.indexOf(L)] : (options[L] != null ? options[L] : options[L.toLowerCase()]);
      if (v != null && v !== '') opts[L] = cleanOption(v);
    }
    const q = pick(o, ALIAS.q), why = pick(o, ALIAS.why), ansRaw = pick(o, ALIAS.ans);
    const missing = [];
    if (!q || !String(q).trim()) missing.push('q');
    for (const L of ['A', 'B', 'C']) if (!opts[L]) missing.push(L);
    if (ansRaw == null || ansRaw === '') missing.push('ans');
    if (!why || !String(why).trim()) missing.push('why');
    if (o.d != null && o.d !== '') return { error: 'Level I questions have three choices (A, B, C); this one has a "D" choice' };
    if (missing.length) return { error: 'Missing required field' + (missing.length > 1 ? 's' : '') + ': ' + missing.join(', ') };
    const ans = letterOf(ansRaw, opts);
    if (!ans) return { error: `Answer must be A, B or C (got "${String(ansRaw).slice(0, 20)}")` };

    let modRaw = pick(o, ALIAS.module);
    if (modRaw != null && ctx.remap && ctx.remap[String(modRaw).trim()]) modRaw = ctx.remap[String(modRaw).trim()];
    if (modRaw === '__skip__') return { error: 'Skipped: you chose not to import lines with this module' };
    if ((modRaw == null || String(modRaw).trim() === '') && ctx.defaultModule) modRaw = ctx.defaultModule;
    if (modRaw == null || String(modRaw).trim() === '') return { error: 'No module: add "module" to the line or choose a default module' };
    const topic = config.topicCode(o.topic);
    const res = resolveModule(modRaw, ctx.tree, topic);
    if (res.unknown) return { unknown: res.unknown, suggestion: res.suggestion, topic };
    const chapter = config.chapterOf(ctx.tree, res.code);

    const wrongIn = pick(o, ALIAS.wrong), wrong = {};
    if (wrongIn && typeof wrongIn === 'object') for (const k of Object.keys(wrongIn)) { const L = letterOf(k, {}); if (L && wrongIn[k] != null && String(wrongIn[k]).trim()) wrong[L] = String(wrongIn[k]).trim(); }
    // A note on why the keyed choice is wrong is not shown, but kept apart: the question checks read it as a sign of a wrong key.
    const denied = wrong[ans] && /[a-z]{3}/i.test(wrong[ans]) && !/^(?:n\/a|none|correct|right)\b/i.test(wrong[ans]) && !/\b(?:is|this is|the) (?:the )?(?:correct|right|key)/i.test(wrong[ans]) ? wrong[ans] : ''; delete wrong[ans];
    const diffIn = String(pick(o, ALIAS.diff) || 'exam').trim().toLowerCase();
    const stem = String(q).trim();
    const id = pick(o, ALIAS.id) != null ? String(pick(o, ALIAS.id)).trim().slice(0, 80) : util.stemId(stem);
    const formulas = formulaIds(pick(o, ALIAS.formulas));
    return {
      q: {
        ...(formulas.length ? { formulas } : {}), ...(denied ? { denied } : {}),
        id, topic: chapter ? chapter.topic : String(o.topic || ctx.defaultTopic || 'QM').toUpperCase(), module: res.code,
        los: String(pick(o, ALIAS.los) || '').trim(), diff: DIFF[diffIn] || 'exam',
        q: stem, A: opts.A, B: opts.B, C: opts.C, ans, why: String(why).trim(), wrong,
        keys: String(pick(o, ALIAS.keys) || '').trim(), source: String(pick(o, ALIAS.source) || '').trim(), note: String(pick(o, ALIAS.note) || '').trim(),
        flagged: false, reported: false, created: ctx.now || Date.now()
      }
    };
  }

  /**
   * Parse a paste into a preview.
   * opts: { tree, bank: [{id, q}] existing questions, defaultModule, remap: {rawModule: code}, now }
   */
  function parseImport(text, opts) {
    opts = opts || {};
    const ctx = { tree: opts.tree || config.TREE, defaultModule: opts.defaultModule || '', remap: opts.remap || {}, defaultTopic: 'QM', now: opts.now };
    const bankStems = new Map(), bankIds = new Set();
    for (const b of opts.bank || []) { bankStems.set(util.norm(b.q), b.id); bankIds.add(b.id); }
    const ex = extract(text);
    const valid = [], duplicates = [], errors = ex.errors.slice(), unknownMap = new Map(), seen = new Map();
    for (const r of ex.records) {
      const n = normalise(r.value, ctx);
      if (n.error) { errors.push({ line: r.line, reason: n.error }); continue; }
      if (n.unknown) {
        const u = unknownMap.get(n.unknown) || { raw: n.unknown, lines: [], suggestion: n.suggestion, topic: n.topic };
        u.lines.push(r.line); unknownMap.set(n.unknown, u); continue;
      }
      const key = util.norm(n.q.q);
      if (bankStems.has(key) || bankIds.has(n.q.id)) { duplicates.push({ line: r.line, stem: n.q.q, where: 'already in your bank' }); continue; }
      if (seen.has(key)) { duplicates.push({ line: r.line, stem: n.q.q, where: 'same as line ' + seen.get(key) }); continue; }
      seen.set(key, r.line); valid.push(Object.assign(n.q, { _line: r.line }));
    }
    errors.sort((x, y) => x.line - y.line);
    return { valid, duplicates, errors, unknown: [...unknownMap.values()], ignored: ex.ignored, found: ex.records.length };
  }

  /** A shareable question pack: JSON Lines with the question fields only. Notes, flags and progress stay private. */
  const PACK_FIELDS = ['id', 'topic', 'module', 'los', 'diff', 'q', 'A', 'B', 'C', 'ans', 'why', 'wrong', 'keys', 'formulas', 'source'];
  function packText(questions) {
    return (questions || []).map(q => {
      const o = {};
      for (const k of PACK_FIELDS) {
        const v = q[k];
        if (v == null || v === '' || (Array.isArray(v) && !v.length) || (k === 'wrong' && (typeof v !== 'object' || !Object.keys(v).length))) continue;
        o[k] = v;
      }
      return JSON.stringify(o);
    }).join('\n') + '\n';
  }

  return { parseImport, extract, resolveModule, normalise, braceDepth, packText, PACK_FIELDS };
});
