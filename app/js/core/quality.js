/* Question checks: contradictions and gaps inside a question that a program can see. It cannot judge the finance or the level:
   a question without a remark is not proven right. A question someone has read and marked as checked is left alone until its
   text or key changes. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'quality', ['util'], function (util) {
  'use strict';
  const L3 = ['A', 'B', 'C'];
  /** What a remark can be about, most serious first. */
  const KINDS = { key: 'The key may be wrong', you: 'You and the key disagree', gap: 'Something is missing', twin: 'Nearly the same as another', style: 'Not how the exam asks' };
  const TWIN = 0.75;

  /** Changes whenever the text or the key changes, so an old "checked" mark no longer counts. */
  const stamp = q => util.cyrb53([q.q, q.A, q.B, q.C, q.ans, q.why].join('\u0001')).toString(36);
  const isChecked = q => !!q.checked && q.checked === stamp(q);

  // ---- numbers in text
  const WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const NUM = /\d[\d,]*(?:\.\d+)?|\.\d+/g;
  const value = s => ({ v: parseFloat(s.replace(/,/g, '')), dec: (s.split('.')[1] || '').length });
  const numbers = s => (String(s || '').match(NUM) || []).map(value);
  /** The one number a choice is about ("$14,047.16", "7.5 years"), or null. */
  function choiceNumber(s) {
    const n = numbers(s); if (n.length !== 1) return null;
    return String(s).replace(NUM, ' ').split(/\s+/).filter(w => /[a-z]{2}/i.test(w)).length <= 3 ? n[0] : null;
  }
  /** Does x, rounded as the choice is, give the choice? 0.0749 also counts for 7.49%. */
  const same = (x, c) => [1, 100, 0.01].some(f => Math.abs(x * f - c.v) <= 0.5001 * Math.pow(10, -c.dec));
  /** Stricter, for saying that a number belongs to another choice: 5.3 is not "5", but 14,047.16 is "14,047". */
  const exact = (x, c) => Math.abs(x - c.v) <= 1e-9 || ((c.dec >= 1 || c.v >= 100) && same(x, c));

  // ---- letters named in the working (capitals only, so "a" in a sentence is never one)
  const RIGHT = [
    /(?:[Cc]orrect|[Rr]ight|[Bb]est) (?:answer|choice|option|response) ?(?:is|:|=|-|–|—)? ?(?:choice |option |answer )?\(?([ABC])\)?(?=[\s.,;:]|$)/g,
    /\b(?:[Cc]hoice|[Oo]ption|[Aa]nswer) \(?([ABC])\)? is (?:therefore |thus )?(?:the )?(?:correct|right|best)\b/g,
    /(?:^|[.;\n] ?)\(?([ABC])\)? is (?:the )?(?:correct|right)\b/g,
    /(?:^|[.;\n] ?)(?:[Aa]nswer|ANSWER|[Kk]ey) ?[:=] ?\(?([ABC])\)?(?=[\s.,;:]|$)/g
  ];
  const WRONG = [/(?:^|[.;\n] ?|[Cc]hoice |[Oo]ption |[Aa]nswer )\(?([ABC])\)? is (?:incorrect|wrong|not correct)\b/g];
  const letters = (list, s) => { const out = new Set(); for (const re of list) for (const m of s.matchAll(re)) out.add(m[1]); return out; };
  const and = list => list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];

  /** Remarks about one question: [{kind, text}]. `mine` = {letter: times chosen while sure}, wrong answers only. */
  function checkOne(q, mine) {
    const out = [], say = (kind, text) => out.push({ kind, text }), K = q.ans, others = L3.filter(L => L !== K), wrong = q.wrong || {};
    const why = String(q.why || '').replace(/[ \t]+/g, ' ').trim(), stem = String(q.q || ''), opt = L => String(q[L] || '');

    // the key against the working
    const named = letters(RIGHT, why), denied = letters(WRONG, why);
    if (named.size && !named.has(K)) say('key', `The working says ${and([...named])} is right, but the key is ${K}.`);
    else if (denied.has(K)) say('key', `The working says ${K} is wrong, but ${K} is the key.`);
    if (wrong[K]) say('key', `There is a note on why ${K} is wrong, but ${K} is the key.`);
    const num = {}; for (const L of L3) num[L] = choiceNumber(opt(L));
    const calc = L3.every(L => num[L]);
    if (calc) {
      const inWhy = numbers(why).map(n => n.v).concat((why.toLowerCase().match(/\b[a-z]+\b/g) || []).filter(w => w in WORDS).map(w => WORDS[w])), given = numbers(stem).map(n => n.v);
      if (inWhy.length && !inWhy.some(x => same(x, num[K]))) {
        const other = others.filter(L => inWhy.some(x => exact(x, num[L])) && !given.some(x => exact(x, num[L])));
        if (other.length === 1) say('key', `The working gives the number in ${other[0]} (${opt(other[0])}) and never the one in ${K} (${opt(K)}).`);
        else say('gap', `The working never gets to the number in ${K} (${opt(K)}).`);
      }
      for (const L of others) {
        const first = numbers(String(wrong[L] || '').slice(0, 24))[0]; if (!first || same(first.v, num[L])) continue;
        const of = L3.filter(x => x !== L && exact(first.v, num[x])); if (of.length === 1) say('key', `The note on ${L} is about the number in ${of[0]}. The letters may be mixed up.`);
      }
    }
    const pairs = [['A', 'B'], ['A', 'C'], ['B', 'C']].filter(([a, b]) => { const plain = L => opt(L).normalize('NFKC').toLowerCase().replace(/[−–—]/g, '-').replace(/\s+/g, ' ').trim(); return plain(a) === plain(b); });
    if (pairs.length) say('key', `${and(pairs[0])} are the same choice.`);

    // the key against what the student is sure of
    const sure = mine ? others.map(L => [L, mine[L] || 0]).sort((a, b) => b[1] - a[1])[0] : null;
    if (sure && sure[1] >= 2) say('you', `You chose ${sure[0]} ${sure[1]} times and were sure of it. Either the key is wrong, or this is worth settling once and for all.`);

    // gaps
    const words = why.split(/\s+/).filter(Boolean).length;
    if (/\b(?:TODO|TBD|FIXME|lorem ipsum|placeholder)\b|\?\?\?|\[\.\.\.\]/i.test([stem, why, q.A, q.B, q.C].join(' '))) say('gap', 'There is unfinished text in it.');
    else if (words < 6) say('gap', words ? `The working is only ${words} word${words === 1 ? '' : 's'} long.` : 'There is no working.');
    const notes = others.filter(L => String(wrong[L] || '').trim());
    if (notes.length === 1) say('gap', `It explains why ${notes[0]} is wrong, but not ${others.find(L => L !== notes[0])}.`);
    if (/\b(?:exhibit|figure|chart|graph|diagram|table)\b(?: \d+)?[^.?]{0,40}\b(?:below|above|shown)\b|\b(?:exhibit|figure|table) \d+\b/i.test(stem) && !/[\n\t|]/.test(stem) && numbers(stem).length < 4) say('gap', 'It points to an exhibit that is not in the text.');

    // style
    if (/\b(?:EXCEPT|NOT|TRUE|FALSE)\b/.test(stem)) say('style', 'It asks with EXCEPT, NOT, TRUE or FALSE. The exam says “most likely” or “least likely”.');
    if (L3.some(L => /\b(?:all|none|both|neither) of the (?:above|other)/i.test(opt(L)) || /\b[ABC] (?:and|or) [ABC]\b/.test(opt(L)))) say('style', 'A choice points to the other choices, like “all of the above”. The exam does not do that.');
    const longest = Math.max(...others.map(L => opt(L).length));
    if (!calc && opt(K).length >= 45 && opt(K).length >= 1.7 * longest) say('style', 'The right choice is much longer than the other two, which gives it away.');
    return out;
  }

  /** Pairs with nearly the same words, numbers included. The same question with other numbers is a fair second question and is not listed. */
  function twins(questions) {
    const grams = questions.map(q => { const w = util.norm([q.q, q.A, q.B, q.C].join(' ')).split(' '), s = new Set(); for (let i = 0; i + 2 < w.length; i++) s.add(w[i] + ' ' + w[i + 1] + ' ' + w[i + 2]); return s; });
    const at = new Map(), out = new Map();
    grams.forEach((s, i) => {
      if (s.size < 5) return;
      // Two sets this alike share one of the rarest few; every gram is looked up, but very common ones are skipped.
      const hits = new Map();
      for (const g of s) { const l = at.get(g); if (l && l.length <= 60) for (const j of l) hits.set(j, (hits.get(j) || 0) + 1); }
      for (const [j, n] of hits) {
        if (n < s.size * 0.4) continue;
        let both = 0; for (const g of s) if (grams[j].has(g)) both++;
        if (both / (s.size + grams[j].size - both) >= TWIN) { if (!out.has(questions[i].id)) out.set(questions[i].id, questions[j]); if (!out.has(questions[j].id)) out.set(questions[j].id, questions[i]); }
      }
      for (const g of s) { const l = at.get(g); if (l) l.push(i); else at.set(g, [i]); }
    });
    return out;
  }

  /** Per question, how often a wrong letter was chosen while sure: Map(id -> {letter: times}). */
  function sureMisses(attempts) {
    const out = new Map();
    for (const a of attempts || []) for (const it of a.items || []) if (it.ans && it.conf === 'sure' && it.q && it.ans !== it.q.ans) { const m = out.get(it.qid) || {}; m[it.ans] = (m[it.ans] || 0) + 1; out.set(it.qid, m); }
    return out;
  }

  /** Everything at once: { byId: Map(id -> remarks), counts: {key, you, gap, twin, style}, look, checked, n, notes: [text] }. */
  function checkAll(questions, attempts) {
    const qs = (questions || []).filter(q => !q.reported), mine = sureMisses(attempts), pair = twins(qs), byId = new Map(), counts = {}; let checked = 0;
    for (const k of Object.keys(KINDS)) counts[k] = 0;
    for (const q of qs) {
      if (isChecked(q)) { checked++; continue; }
      const list = checkOne(q, mine.get(q.id)), t = pair.get(q.id);
      if (t) list.push({ kind: 'twin', text: `Nearly the same as “${t.q.slice(0, 90)}${t.q.length > 90 ? '…' : ''}” (${t.module}).` });
      if (!list.length) continue;
      byId.set(q.id, list); for (const k of new Set(list.map(x => x.kind))) counts[k]++;
    }
    // The bank as a whole: patterns that let someone guess right without knowing the subject.
    const notes = [], share = (n, d) => Math.round(n / d * 100), wordy = qs.filter(q => !L3.every(L => choiceNumber(q[L])));
    if (qs.length >= 40) { const c = L3.map(L => [L, qs.filter(q => q.ans === L).length]).sort((a, b) => b[1] - a[1])[0]; if (c[1] / qs.length > 0.45) notes.push(`${c[0]} is right in ${share(c[1], qs.length)}% of your questions; about 33% would be even. Guessing ${c[0]} pays off here, not in the exam.`); }
    if (wordy.length >= 40) { const n = wordy.filter(q => L3.every(L => L === q.ans || String(q[L]).length < String(q[q.ans]).length)).length; if (n / wordy.length > 0.5) notes.push(`The right choice is the longest one in ${share(n, wordy.length)}% of your questions in words; about 33% would be even. Picking the longest pays off here, not in the exam.`); }
    return { byId, counts, look: byId.size, checked, n: qs.length, notes };
  }

  return { KINDS, stamp, isChecked, checkOne, checkAll, twins, sureMisses };
});
