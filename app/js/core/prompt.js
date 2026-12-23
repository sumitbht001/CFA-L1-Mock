/* Text builders for the clipboard: "Ask Claude for more", "Copy for Claude" and "Copy booklet". */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'prompt', ['util', 'config'], function (util, config) {
  'use strict';
  const DIFF_TEXT = { warm: 'warm-up: single-step questions on core definitions, relationships and formulas', exam: 'exam level: like the real exam, many need two or three steps', hard: 'hard: multi-step, with subtle distractors from the tougher corners of the module' };

  /** Ready-to-paste prompt asking Claude for new questions in the import format. */
  function askForMore(o) {
    const mod = config.moduleIndex(o.tree).get(o.module) || { code: o.module, name: '', chapter: '', chapterName: '' };
    const diff = o.diff || 'exam', fx = o.formulas || [], topic = mod.topic || 'QM';
    const topicName = (config.TOPICS.find(t => t.code === topic) || { name: topic }).name;
    // A topic's single built-in chapter carries the topic's own name: don't say it twice.
    const chapter = mod.chapter && !util.norm(topicName).includes(util.norm(mod.chapterName)) ? `, chapter ${mod.chapter} "${mod.chapterName}"` : '';
    const example = JSON.stringify({ topic, module: mod.code, los: 'short learning outcome', diff, q: 'question stem', A: 'choice A', B: 'choice B', C: 'choice C', ans: 'B', why: 'why B is right, with the full working', wrong: { A: 'the mistake behind A', C: 'the mistake behind C' }, keys: 'N=10 → I/Y=5 → PMT=50 → FV=1000 → CPT PV', ...(fx.length ? { formulas: [fx[0].id] } : {}) });
    const avoid = (o.existing || []).slice(0, 60).map(s => '- ' + String(s).replace(/\s+/g, ' ').slice(0, 120));
    return [
      `Write ${o.count} CFA Program Level I practice questions for ${topicName}${chapter}, module ${mod.code} "${mod.name}".`,
      `Difficulty: ${DIFF_TEXT[diff]}.`,
      '',
      'Rules:',
      '- Level I style: standalone multiple choice with exactly three choices, A, B and C, and exactly one correct answer. Spread the correct letters across A, B and C.',
      '- Use real exam phrasing ("is closest to", "most likely", "least likely"). Every wrong choice should come from a specific, common candidate mistake.',
      '- Stay inside this module of the current Level I curriculum. Put a short learning outcome in "los".',
      '- Work every calculation out fully and check it before writing the question; the correct choice must match your result as rounded in the choices.',
      '- Where a TI BA II Plus helps, give keystrokes in "keys" with steps separated by " → ". Otherwise use "".',
      '- Maths in plain text, like (1 + 0.06/12)^60. No LaTeX, no Markdown.',
      fx.length ? '- If a question uses one of these formulas, list its id in "formulas" (an array, usually one id): ' + fx.map(f => `${f.id} (${f.n})`).join(', ') + '. Otherwise leave "formulas" out.' : '',
      avoid.length ? '- Do not repeat or closely copy these existing questions:\n' + avoid.join('\n') : '',
      '',
      `Output only JSON Lines: one JSON object per line, ${o.count} lines, nothing else (no intro, no code fences). Every line must include "module": "${mod.code}". Format:`,
      example
    ].filter(x => x !== '').join('\n');
  }

  function questionBlock(q) {
    return [q.q, `A. ${q.A}`, `B. ${q.B}`, `C. ${q.C}`].join('\n');
  }
  const CONF = { sure: 'Sure', unsure: 'Unsure', guess: 'Guess' };

  /** Copy one answered question for a Claude chat. */
  function forClaude(q, mine, conf) {
    return [
      'I am studying for CFA Level I. Please explain this practice question simply, step by step, and double-check whether the keyed answer is right. If the key is wrong, tell me the correct choice and the corrected working.',
      '',
      `Module: ${q.module}${q.los ? ' (' + q.los + ')' : ''}`,
      '',
      questionBlock(q),
      '',
      `Keyed answer: ${q.ans}`,
      `Explanation given: ${q.why}`,
      q.keys ? `BA II Plus: ${q.keys}` : '',
      `My answer: ${mine || 'left blank'}${conf ? ' (I marked it: ' + CONF[conf] + ')' : ''}`
    ].filter(x => x !== '').join('\n');
  }

  /** Plain-text booklet: questions first, answers after. */
  function booklet(title, items) {
    const out = [title, ''];
    items.forEach((it, i) => { out.push(`${i + 1}. [${it.q.module}] ${it.q.q}`, `   A. ${it.q.A}`, `   B. ${it.q.B}`, `   C. ${it.q.C}`, ''); });
    out.push('Answers', '');
    items.forEach((it, i) => {
      out.push(`${i + 1}. ${it.q.ans}${it.ans ? ' (you: ' + it.ans + ')' : ''}: ${it.q.why}`);
      for (const L of ['A', 'B', 'C']) if (it.q.wrong && it.q.wrong[L]) out.push(`   Why not ${L}: ${it.q.wrong[L]}`);
      if (it.q.keys) out.push(`   BA II Plus: ${it.q.keys}`);
    });
    return out.join('\n');
  }
  return { askForMore, forClaude, booklet };
});
