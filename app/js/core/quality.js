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
  const KINDS = { key: 'The key may be wrong', you: 'You and the key disagree', gap: 'Something is missing or mixed up', twin: 'Nearly the same as another', style: 'Not how the exam asks' };
  const TWIN = 0.75;

  /** Changes whenever the text or the key changes, so an old "checked" mark no longer counts. */
  const stamp = q => util.cyrb53([q.q, q.A, q.B, q.C, q.ans, q.why].join('\u0001')).toString(36);
  const isChecked = q => !!q.checked && q.checked === stamp(q);

  // ---- numbers in text
  const WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6 };
  const NUM = /\d[\d,]*(?:\.\d+)?|\.\d+/g;
  const value = s => ({ v: parseFloat(s.replace(/,/g, '')), dec: (s.split('.')[1] || '').length });
  const numbers = s => [...String(s || '').matchAll(NUM)].map(m => Object.assign(value(m[0]), { at: m.index }));
  /** Numbers that end a calculation: after "=" or "≈", and not themselves followed by more arithmetic. */
  function results(s) {
    const out = [];
    for (const m of s.matchAll(/(?:[=≈≅]|\b(?:equals|gives)\b)\s*(?:about |approximately |roughly )?([−–-]?)\s*(?:[A-Z]{0,3}[$€£¥])?\s*([−–-]?)(\d[\d,]*(?:\.\d+)?|\.\d+)(?!\d)/g)) {
      const end = m.index + m[0].length;
      if (!/^\s*%?\s*(?:[+×*÷/^·−–-]\s*[(\d$€£.√]|x \d|\()/.test(s.slice(end, end + 12))) out.push(Object.assign(value(m[3]), { neg: !!(m[1] || m[2]), at: end }));
    }
    return out;
  }
  const SCALES = [[/million|\d ?mn?\b/i, [1e-6, 1e-3]], [/billion|\d ?bn\b/i, [1e-9, 1e-6, 1e-3]], [/thousand|\d ?k\b/i, [1e-3]], [/\bbps?\b|basis point/i, [1e4]], [/month/i, [12]], [/year/i, [1 / 12]]];
  /** The one number a choice is about ("$14,047.16", "7.5 years"), or null. "Level 2" is a name, not a number. */
  function choiceNumber(s) {
    s = String(s); const n = numbers(s); if (n.length !== 1 || /\b(?:level|tier|type|phase|stage|step|class|schedule|standard|year|quarter|day|month|model|fund|bond|stock|portfolio|project|company|statement) ?\d/i.test(s)) return null;
    if (s.replace(NUM, ' ').split(/\s+/).filter(w => /[a-z]{2}/i.test(w)).length > 3) return null;
    return Object.assign(n[0], { neg: /^[^\d]*[−–-]\s*[$€£]?\s*[\d.]/.test(s), pct: /%/.test(s), scale: [1, 100, 0.01].concat(...SCALES.filter(x => x[0].test(s)).map(x => x[1]), n[0].v >= 1e5 ? [1e3, 1e6, 1e9] : []) });
  }
  /** Can x in the working stand for the choice? Generous: other units, and choices rounded to tens or hundreds. */
  function stands(x, c) {
    const zeros = c.dec || c.v < 100 ? 0 : /0*$/.exec(String(c.v))[0].length, tol = Math.max(0.5001 * Math.pow(10, -c.dec), zeros ? Math.min(0.5 * Math.pow(10, zeros), 0.01 * c.v, 0.45 * c.gap) : 0);
    return c.scale.some(f => Math.abs(x.v * f - c.v) <= tol);
  }
  /** Is x this choice's own number? Strict, for saying that a number belongs to another choice: 5.3 is not "5", and 10 is not "$1,000". */
  const is = (x, c) => (c.pct && x.v < 1 && x.dec > 2 ? [1, 100] : [1]).some(f => Math.abs(x.v * f - c.v) <= (c.dec >= 1 || c.v >= 100 ? 0.5001 * Math.pow(10, -c.dec) : 1e-9));

  // ---- letters named in the working: capitals only, and "A" only where it cannot be the article
  const L_ = String.raw`(?:\(?([BC])\)?(?![\w'’(])|\(?(A)\)?(?=\s*(?:$|[.,;:!)\]–—]|because\b|since\b|as\b)))`;
  const ANSWER = [
    new RegExp(String.raw`\b(?:[Cc]orrect|[Rr]ight|[Bb]est|[Ff]inal) (?:answer|choice|option|response)(?: here)? ?(?:is|:|=|-|–|—)? ?(?:therefore |thus |clearly )?(?:choice |option |answer )?` + L_, 'g'),
    new RegExp(String.raw`\b[Tt]he answer is (?:therefore |thus |clearly )?(?:choice |option )?` + L_, 'g'),
    new RegExp(String.raw`(?:^|[.;(\n] ?)(?:[Aa]nswer|ANSWER|[Kk]ey|[Cc]orrect) ?[:=]? ?(?:is )?(?:choice |option )?` + L_, 'g')
  ];
  ANSWER.push(new RegExp(String.raw`\bmakes (?:choice |option |answer )?` + L_.replace(/because/, 'the\\b|correct\\b|right\\b|because') + String.raw`(?= (?:the )?(?:correct|right|best))`, 'g'));
  const VERDICT = String.raw`(?:therefore |thus |also |both |clearly )?(?:the )?(correct|right|(?:most )?accurate|best (?:answer|choice|option)|incorrect|inaccurate|wrong|not correct|not right|not accurate)\b(?! (?:to|that|about|in)\b)`;
  const ONE = new RegExp(String.raw`(^|[.,;:(\n–—] ?|\b(?:[Ss]o|[Tt]herefore|[Tt]hus|[Hh]ence|[Oo]nly|[Aa]nd|[Bb]ut|[Ww]hile|[Ww]hereas|that|means|makes|[Cc]hoice|[Oo]ption|[Aa]nswer),? )\(?([ABC])\)? is ` + VERDICT, 'g');
  const TWO = new RegExp(String.raw`(^|[.,;:(\n–—] ?|\b(?:[Ss]o|[Tt]herefore|[Tt]hus|[Hh]ence|[Aa]nd|[Bb]ut|[Ww]hile|[Ww]hereas|that|[Bb]oth|[Cc]hoices|[Oo]ptions|[Aa]nswers),? )\(?([ABC])\)? and \(?([ABC])\)? are ` + VERDICT, 'g');
  /** Letters that are names in the question (Analyst A, Bonds B and C), so "B is right" need not be about a choice. */
  const NAMES = /\b(?!(?:[Cc]hoice|[Oo]ption|[Aa]nswer)s? )[A-Za-z]{3,} \(?[ABC]\)?(?![\w'’])/;
  /** The question asks for the wrong or least fitting statement, so "B is incorrect" can be the reason B is the answer. */
  const LEAST = /\bleast\b|\b(?:incorrect|inaccurate|untrue|false|except|violat\w*|inconsistent)\b|\bnot\b/i;
  /** { answer, right, wrong }: letters the working calls the answer, right, or wrong. */
  function letters(why, stem, options) {
    const s = why.replace(/[*_]{1,2}(?=\S)|(?<=\S)[*_]{1,2}(?=[\s.,;:)]|$)/g, ''), answer = new Set(), right = new Set(), wrong = new Set(), names = NAMES.test(stem + '\n' + options), least = LEAST.test(stem);
    for (const re of ANSWER) for (const m of s.matchAll(re)) answer.add(m[1] || m[2]);
    const first = /^\(?([ABC])\)?[.:)] ?(?=\S)/.exec(s) || /^\(([ABC])\) /.exec(s);      // "B. The client owns…", unless the choices are gone through one by one
    if (first && L3.every(L => L === first[1] || !new RegExp('(?:^|[.;\\n] ?)\\(?' + L + '\\)?[.:)] ').test(s))) answer.add(first[1]);
    const put = (lead, list, verdict) => {
      if (names && !/choice|option|answer/i.test(lead)) return;
      const good = !/^(?:in|wrong|not)/.test(verdict);
      for (const L of list) (good ? (!least && /^(?:so|therefore|thus|hence)/i.test(lead) ? answer : right) : wrong).add(L);
    };
    for (const m of s.matchAll(ONE)) put(m[1], [m[2]], m[3]);
    for (const m of s.matchAll(TWO)) put(m[1], [m[2], m[3]], m[4]);
    return { answer, right, wrong, least };
  }
  const and = list => list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
  const plain = s => String(s).normalize('NFKC').toLowerCase().replace(/[−–—]/g, '-').replace(/\s+/g, ' ').trim();

  /** Remarks about one question: [{kind, text}]. mine = {letter: times chosen while sure}, wrong answers only. o.both: this bank normally explains both wrong choices. */
  function checkOne(q, mine, o) {
    const out = [], say = (kind, text) => out.push({ kind, text }), K = q.ans, others = L3.filter(L => L !== K), wrong = q.wrong || {};
    const why = String(q.why || '').replace(/[ \t]+/g, ' ').trim(), stem = String(q.q || ''), opt = L => String(q[L] == null ? '' : q[L]);

    // the letters named in the working against the key
    const at = letters(why, stem, L3.map(opt).join('\n'));
    if (at.answer.size) { if (!at.answer.has(K)) say('key', `The working says the answer is ${and([...at.answer])}, but the key is ${K}.`); }
    else if (at.least) { if (at.right.size === 2 && at.right.has(K) && at.wrong.size === 1 && !at.wrong.has(K)) say('key', `It asks for the statement that does not fit. The working calls ${[...at.wrong][0]} wrong and ${K} right, but the key is ${K}.`); }
    else if (at.right.size && !at.right.has(K)) say('key', `The working says ${and([...at.right])} ${at.right.size > 1 ? 'are' : 'is'} right, but the key is ${K}.`);
    else if (at.wrong.has(K) && !at.right.has(K)) say('key', `The working says ${K} is wrong, but ${K} is the key.`);
    const against = !!(wrong[K] || q.denied);
    if (against) say('key', `There is a note on why ${K} is wrong, but ${K} is the key.`);

    // the numbers in the working against the key
    const num = {}; for (const L of L3) num[L] = choiceNumber(opt(L));
    const calc = L3.every(L => num[L]), res = results(why);
    if (calc) {
      for (const L of L3) num[L].gap = Math.min(...L3.filter(x => x !== L).map(x => Math.abs(num[x].v - num[L].v)).filter(d => d > 0), Infinity);
      const all = numbers(why), given = numbers(stem), last = res[res.length - 1], isGiven = x => given.some(g => g.v === x.v);
      const words = [...why.toLowerCase().matchAll(/\b[a-z]+\b/g)].filter(m => m[0] in WORDS).map(m => ({ v: WORDS[m[0]], dec: 0, at: m.index }));
      const reached = all.concat(words).filter(x => stands(x, num[K])), owner = x => { const l = others.filter(L => is(x, num[L])); return l.length === 1 && !isGiven(x) ? l[0] : null; };
      if (all.length && !reached.length) {
        const from = [...new Set((last && owner(last) ? [last] : all.filter(x => x.dec || x.v >= 100 || res.some(r => r.v === x.v))).map(owner).filter(Boolean))];
        if (from.length === 1) say('key', `The working gives the number in ${from[0]} (${opt(from[0])}) and never the one in ${K} (${opt(K)}).`);
        else if (res.length) say('gap', `The working never gets to the number in ${K} (${opt(K)}).`);
      } else if (last && owner(last) && reached.every(x => x.at < last.at && (isGiven(x) || given.some(g => stands(g, num[K])))) && !res.some(x => stands(x, num[K])))
        say('key', `The working ends at the number in ${owner(last)} (${opt(owner(last))}), not at the one in ${K} (${opt(K)}).`);
      else if (last && last.neg && !num[K].neg && stands(last, num[K])) { const m = others.find(L => num[L].neg && num[L].v === num[K].v); if (m) say('key', `The working ends at a negative number, as in ${m} (${opt(m)}), but the key is ${K} (${opt(K)}).`); }
      const head = L => numbers(String(wrong[L] || '').slice(0, 24))[0], [x, y] = others, hx = head(x), hy = head(y);
      if (hx && hy && is(hx, num[y]) && is(hy, num[x]) && !is(hx, num[x])) say('gap', `The notes on ${x} and ${y} look swapped: each is about the number in the other.`);
    }
    const pairs = [['A', 'B'], ['A', 'C'], ['B', 'C']].filter(([a, b]) => plain(opt(a)) === plain(opt(b)));
    if (pairs.length) say('key', `${and(pairs[0])} are the same choice.`);

    // the key against what the student is sure of
    const sure = mine ? others.map(L => [L, mine[L] || 0]).sort((a, b) => b[1] - a[1])[0] : null;
    if (sure && sure[1] >= 2) say('you', `You chose ${sure[0]} ${sure[1]} times and were sure of it. Either the key is wrong, or this is worth settling once and for all.`);

    // gaps
    const words = why.split(/\s+/).filter(Boolean).length;
    if (/\b(?:TODO|TBD|FIXME|lorem ipsum|placeholder)\b|\?\?\?|\[\.\.\.\]/i.test([stem, why, q.A, q.B, q.C].join(' '))) say('gap', 'There is unfinished text in it.');
    else if (words < 6 && !res.length) say('gap', words ? `The working is only ${words} word${words === 1 ? '' : 's'} long.` : 'There is no working.');
    const notes = others.filter(L => String(wrong[L] || '').trim()), missing = others.find(L => L !== notes[0]);
    if (notes.length === 1 && !against) say(o && o.both ? 'key' : 'gap', `It explains why ${notes[0]} is wrong, but not ${missing}.${o && o.both ? ` Your other questions explain both wrong choices, so ${missing} may be the right one.` : ''}`);
    if ((/\b(?:Exhibit|Table|Figure|Chart) \d+\b(?!%|\.\d)/.test(stem) || /\b(?:exhibit|table|chart|graph|diagram|figure)s? (?:(?:shown|given|presented|provided) )?(?:below|above)(?=\s*(?:[,.:;?]|$)|\s+shows?\b)|\b(?:following|above|below) (?:exhibit|table|chart|graph|diagram)\b/i.test(stem)) && !/[\n\t|]/.test(stem) && numbers(stem).length < 4) say('gap', 'It points to an exhibit that is not in the text.');

    // style
    if (/\b(?:EXCEPT|NOT|TRUE|FALSE)\b/.test(stem)) say('style', 'It asks with EXCEPT, NOT, TRUE or FALSE. The exam says “most likely” or “least likely”.');
    if (L3.some(L => /\b(?:all|none|both|neither) of the (?:above|other)/i.test(opt(L)) || (!NAMES.test(stem) && /(?:^|\b(?:both|either|neither|choices?|options?|answers?) )[ABC] (?:and|or|nor) [ABC]\b/.test(opt(L).replace(/^(?:Both|Either|Neither) /, ''))))) say('style', 'A choice points to the other choices, like “all of the above”. The exam does not do that.');
    const longest = Math.max(...others.map(L => opt(L).length));
    if (!calc && opt(K).length >= 45 && opt(K).length >= 1.7 * longest) say('style', 'The right choice is much longer than the other two, which gives it away.');
    return out;
  }

  /** Pairs with nearly the same words, the same numbers and at least two choices in common. The same question with other numbers is a fair second question and is not listed. */
  function twins(questions) {
    const grams = questions.map(q => { const w = util.norm([q.q, q.A, q.B, q.C].join(' ')).split(' '), s = new Set(); for (let i = 0; i + 2 < w.length; i++) s.add(w[i] + ' ' + w[i + 1] + ' ' + w[i + 2]); return s; });
    const nums = q => numbers(q.q).map(x => x.v).sort((a, b) => a - b).join('|'), opts = q => L3.map(L => plain(q[L]));
    const alike = (a, b) => nums(a) === nums(b) && opts(a).filter(x => opts(b).includes(x)).length >= 2;
    const at = new Map(), out = new Map();
    grams.forEach((s, i) => {
      if (s.size < 5) return;
      // Look up every group of three words in the questions before this one; very common groups are skipped.
      const hits = new Map();
      for (const g of s) { const l = at.get(g); if (l && l.length <= 60) for (const j of l) hits.set(j, (hits.get(j) || 0) + 1); }
      for (const [j, n] of hits) {
        if (n < s.size * 0.4) continue;
        let both = 0; for (const g of s) if (grams[j].has(g)) both++;
        if (both / (s.size + grams[j].size - both) >= TWIN && alike(questions[i], questions[j])) { if (!out.has(questions[i].id)) out.set(questions[i].id, questions[j]); if (!out.has(questions[j].id)) out.set(questions[j].id, questions[i]); }
      }
      for (const g of s) { const l = at.get(g); if (l) l.push(i); else at.set(g, [i]); }
    });
    return out;
  }
  const twinRemark = t => ({ kind: 'twin', text: `Nearly the same as “${t.q.slice(0, 90)}${t.q.length > 90 ? '…' : ''}” (${t.module}).` });
  /** Does this set of questions normally explain both wrong choices? Then a single note is a sign that the key is off. */
  function explainsBoth(qs) {
    const n = qs.map(q => L3.filter(L => L !== q.ans && String((q.wrong || {})[L] || '').trim()).length).filter(Boolean);
    return n.length >= 20 && n.filter(x => x === 2).length / n.length >= 0.9;
  }

  /** Per question, how often a wrong letter was chosen while sure: Map(id -> {letter: times}). */
  function sureMisses(attempts) {
    const out = new Map();
    for (const a of attempts || []) for (const it of a.items || []) if (it.ans && it.conf === 'sure' && it.q && it.ans !== it.q.ans) { const m = out.get(it.qid) || {}; m[it.ans] = (m[it.ans] || 0) + 1; out.set(it.qid, m); }
    return out;
  }

  /** Everything at once: { byId: Map(id -> remarks), counts: {key, you, gap, twin, style}, look, checked, n, notes: [text] }. */
  function checkAll(questions, attempts) {
    const qs = (questions || []).filter(q => !q.reported), mine = sureMisses(attempts), pair = twins(qs), byId = new Map(), counts = {}, o = { both: explainsBoth(qs) }; let checked = 0;
    for (const k of Object.keys(KINDS)) counts[k] = 0;
    for (const q of qs) {
      if (isChecked(q)) { checked++; continue; }
      const list = checkOne(q, mine.get(q.id), o), t = pair.get(q.id);
      if (t) list.push(twinRemark(t));
      if (!list.length) continue;
      byId.set(q.id, list); for (const k of new Set(list.map(x => x.kind))) counts[k]++;
    }
    // The bank as a whole: patterns that let someone guess right without knowing the subject.
    const notes = [], share = (n, d) => Math.round(n / d * 100), wordy = qs.filter(q => !L3.every(L => choiceNumber(q[L])));
    if (qs.length >= 40) { const c = L3.map(L => [L, qs.filter(q => q.ans === L).length]).sort((a, b) => b[1] - a[1])[0]; if (c[1] / qs.length > 0.45) notes.push(`${c[0]} is right in ${share(c[1], qs.length)}% of your questions; about 33% would be even. Guessing ${c[0]} pays off here, not in the exam.`); }
    if (wordy.length >= 40) { const n = wordy.filter(q => L3.every(L => L === q.ans || String(q[L]).length < String(q[q.ans]).length)).length; if (n / wordy.length > 0.5) notes.push(`The right choice is the longest one in ${share(n, wordy.length)}% of your questions in words; about 33% would be even. Picking the longest pays off here, not in the exam.`); }
    return { byId, counts, look: byId.size, checked, n: qs.length, notes };
  }

  /** Remarks for questions about to be imported, compared with the bank as well: Map(question -> remarks). */
  function checkNew(list, bank) {
    const o = { both: explainsBoth(list.length >= 20 ? list : list.concat(bank)) }, pair = list.length ? twins(bank.concat(list)) : new Map();
    return new Map(list.map(q => { const t = pair.get(q.id); return [q, checkOne(q, null, o).concat(t ? [twinRemark(t)] : [])]; }).filter(x => x[1].length));
  }

  return { KINDS, checkNew, stamp, isChecked, checkOne, checkAll, twins, sureMisses };
});
