/* The one editable config: topics, exam weights, the QM chapter -> module tree, exam timing and default settings.
   To switch a topic on later, set active:true here (or tick it in Settings) and add its chapters to the tree. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'config', ['util'], function (util) {
  'use strict';

  // Exam weight ranges (% of the exam). Could not be confirmed against CFA Institute's own 2027 page from
  // this build environment, so they ship marked unverified; edit them in Settings.
  const TOPICS = [
    { code: 'ETH', name: 'Ethical and Professional Standards', lo: 10, hi: 15, active: false },
    { code: 'QM', name: 'Quantitative Methods', lo: 11, hi: 14, active: true },
    { code: 'ECO', name: 'Economics', lo: 6, hi: 9, active: false },
    { code: 'FSA', name: 'Financial Statement Analysis', lo: 11, hi: 14, active: false },
    { code: 'CF', name: 'Corporate Finance (formerly Corporate Issuers)', lo: 6, hi: 9, active: false },
    { code: 'EQ', name: 'Equity Investments', lo: 11, hi: 14, active: false },
    { code: 'FI', name: 'Fixed Income', lo: 11, hi: 14, active: false },
    { code: 'DER', name: 'Derivatives', lo: 5, hi: 8, active: false },
    { code: 'ALT', name: 'Alternative Investments', lo: 7, hi: 10, active: false },
    { code: 'PM', name: 'Portfolio Management', lo: 8, hi: 12, active: false }
  ];
  const WEIGHTS_VERIFIED = false;

  const m = (code, name) => ({ code, name });
  const parts = (prefix, n, label) => Array.from({ length: n }, (_, i) => m(prefix + (i + 1), label + ' part ' + (i + 1)));
  const TREE = [
    { topic: 'QM', code: '1.0', name: 'Time Value of Money', modules: [m('1.0.1', 'About Quants, risk aversion'), m('1.0.2', 'Intro to TVM'), m('1.0.3', 'TVM: different compounding frequencies'), m('1.0.5', 'TVM: stated and effective annual rates (SAR, EAR)'), m('1.0.6', 'TVM: annuities, perpetuities'), m('1.0.7', 'Uneven cash flows')] },
    { topic: 'QM', code: '1.1', name: 'Rates and Returns', modules: [m('1.1.1', 'HPR, arithmetic mean, geometric mean'), m('1.1.2', 'Harmonic mean, trimmed mean'), m('1.1.4', 'Time-weighted and money-weighted returns'), m('1.1.5', 'Annualized and other returns'), m('1.1.6', 'Leveraged returns')] },
    { topic: 'QM', code: '1.2', name: 'TVM in Finance', modules: [m('1.2.1', 'TVM for finance')] },
    { topic: 'QM', code: '1.3', name: 'Organizing, Visualizing and Describing Data', modules: [m('1.3.0', 'Organizing and visualizing data'), m('1.3.1', 'Central tendency'), m('1.3.2', 'Dispersion'), m('1.3.3', 'Skewness, kurtosis, covariance')] },
    { topic: 'QM', code: '1.4', name: 'Probability', modules: [m('1.4.1', 'Probability basics 1'), m('1.4.2', 'Probability basics 2'), m('1.4.3', 'Probability trees')] },
    { topic: 'QM', code: '1.5', name: 'Portfolio Mathematics', modules: [m('1.5.1', 'Portfolio mathematics')] },
    { topic: 'QM', code: '1.6', name: 'Probability Distributions', modules: [m('1.6.1', 'Probability distributions'), m('1.6.2', 'Normal distribution, z-table'), m('1.6.3', 'Confidence intervals'), m('1.6.4', 'Normal and lognormal distributions')] },
    { topic: 'QM', code: '1.7', name: 'Simulation Methods', modules: [m('1.7.1', 'Simulation methods intro'), m('1.7.2', 'Simulation in Excel'), m('1.7.3', 'Binomial model'), m('1.7.4', 'Shape of the binomial model')] },
    { topic: 'QM', code: '1.8', name: 'Sampling and Estimation', modules: [m('1.8.1', 'Sampling and central limit theorem'), m('1.8.2', 'Point estimates, t-distribution')] },
    { topic: 'QM', code: '1.9', name: 'Hypothesis Testing', modules: parts('1.9.', 5, 'Hypothesis testing') },
    { topic: 'QM', code: '1.9A', name: 'Simple Linear Regression', modules: parts('1.9A.', 4, 'Linear regression') },
    { topic: 'QM', code: '1.9C', name: 'Big Data', modules: parts('1.9C.', 2, 'Intro to big data') }
  ];

  const PACE_SEC = 90;              // 270 minutes / 180 questions
  const EXAM_QUESTIONS = 180;
  const MOCKS = {
    quant: { label: 'Quant mock', n: 22, minutes: 33 },
    long: { label: 'Long Quant mock', n: 45, minutes: 67.5 },
    full: { label: 'Full mock', n: 180, sessions: 2, perSession: 90, minutesPerSession: 135, breakMinutes: 30 }
  };
  const PRACTICE_TARGET = 70;
  const LEITNER_DAYS = [1, 3, 7, 14];
  const DIFFS = { warm: 'Warm-up', exam: 'Exam level', hard: 'Hard' };
  // Why a question was missed, for the mistake log. Codes are stored; labels and hints can change freely.
  const WHY = [
    { code: 'concept', label: 'Concept', hint: 'Did not know or misunderstood the idea' },
    { code: 'calc', label: 'Calc', hint: 'Right method, slipped on the numbers or keystrokes' },
    { code: 'misread', label: 'Misread', hint: 'Misread the question or an option' },
    { code: 'rushed', label: 'Rushed', hint: 'Hurried, or ran short of time' },
    { code: 'careless', label: 'Careless', hint: 'Knew it and still picked the wrong one' }
  ];

  const DEFAULT_SETTINGS = {
    examDate: '2027-05-15',
    studied: { QM: '1.9C.2' },       // studied-up-to marker per topic (everything studied by default)
    dailyGoal: 30,
    bankTarget: 15,
    topics: TOPICS,
    weightsVerified: WEIGHTS_VERIFIED,
    tree: TREE,
    timer: { drillTimer: false, reveal: 'each', hideMockTimer: false },
    theme: 'auto',
    reminder: { on: false, time: '19:00' },
    savedConfigs: [],
    lastBackupDay: ''
  };

  /** Fill gaps in stored settings with defaults (new fields added by later versions). */
  function withDefaults(s) {
    const d = util.clone(DEFAULT_SETTINGS);
    s = s ? util.clone(s) : {};
    const out = Object.assign(d, s);
    out.timer = Object.assign(d.timer, s.timer || {});
    out.reminder = Object.assign(util.clone(DEFAULT_SETTINGS.reminder), s.reminder || {});
    out.studied = Object.assign(util.clone(DEFAULT_SETTINGS.studied), s.studied || {});
    if (!Array.isArray(out.tree) || !out.tree.length) out.tree = util.clone(TREE);
    if (!Array.isArray(out.topics) || !out.topics.length) out.topics = util.clone(TOPICS);
    else { // keep any topic added to the code later
      for (const t of TOPICS) if (!out.topics.find(x => x.code === t.code)) out.topics.push(util.clone(t));
    }
    return out;
  }

  // ---- tree helpers -------------------------------------------------------
  function chapters(tree, topic) { return tree.filter(c => !topic || c.topic === topic); }
  /** Flat, ordered module list with chapter info. */
  function modules(tree, topic) {
    const out = []; let i = 0;
    for (const c of tree) { if (topic && c.topic !== topic) continue; for (const mod of c.modules) out.push({ code: mod.code, name: mod.name, chapter: c.code, chapterName: c.name, topic: c.topic, order: i++ }); }
    return out;
  }
  function moduleIndex(tree) { const map = new Map(); for (const mm of modules(tree)) map.set(mm.code, mm); return map; }
  function chapterOf(tree, code) { const c = tree.find(ch => ch.modules.some(x => x.code === code)); return c || null; }

  // Names for modules that question files may bring along before they are in the tree (see planModules).
  const KNOWN_NAMES = {
    'PM-1': 'Portfolio Management', 'PM-1.1': 'Portfolio Risk and Return: Part I', 'PM-1.2': 'Portfolio Risk and Return: Part II',
    'PM-1.3': 'Portfolio Management: An Overview', 'PM-1.4': 'Basics of Portfolio Planning and Construction',
    'PM-1.5': 'The Behavioral Biases of Individuals', 'PM-1.6': 'Introduction to Risk Management'
  };
  const isCode = s => /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+)+$/i.test(s);
  /** Topic code for a topic code or name ("pm", "Portfolio Management"), or '' if it isn't one of the exam's topics. */
  function topicCode(raw, topics) {
    const s = String(raw == null ? '' : raw).trim(); if (!s) return '';
    const t = (topics || TOPICS).find(x => x.code.toLowerCase() === s.toLowerCase() || util.norm(x.name) === util.norm(s));
    return t ? t.code : '';
  }
  /** The name to suggest for a module that is about to be created: a known name, the title itself, or nothing for a bare code. */
  function suggestName(raw) { const s = String(raw).trim(); return KNOWN_NAMES[s.toUpperCase()] || (isCode(s) ? '' : s); }

  /**
   * Work out the module tree after adding modules that imported questions ask for but the tree does not have.
   * wants: [{ raw, topic, name }] where raw is a code ("PM-1.2") or a title ("Understanding Income Statements").
   * A code goes into the chapter it belongs to (PM-1), made if needed; a title gets the next free code in its topic's own chapter.
   * Returns a new tree and topics (any topic that gains a module is switched on), remap { raw: code } and what was added. Inputs are not changed.
   */
  function planModules(tree, topics, wants) {
    tree = util.clone(tree); topics = util.clone(topics);
    const remap = {}, added = [], activated = [], same = (a, b) => a.toLowerCase() === b.toLowerCase();
    const taken = c => tree.some(ch => ch.modules.some(x => same(x.code, c)));
    const nextIn = ch => { let i = ch.modules.length + 1; while (taken(ch.code + '.' + i)) i++; return ch.code + '.' + i; };
    for (const w of wants || []) {
      const raw = String(w.raw).trim(); if (!raw || remap[raw]) continue;
      const asChapter = tree.find(c => same(c.code, raw));          // "1.4" is a chapter here: the module goes inside it
      const byCode = !asChapter && isCode(raw);
      let chCode = byCode ? raw.slice(0, raw.lastIndexOf('.')) : '', chapter = asChapter || (byCode ? tree.find(c => same(c.code, chCode)) : null);
      const known = chapter ? chapter.topic : topicCode(w.topic, topics) || topicCode(raw.split(/[-.]/)[0], topics), topic = known || 'QM';
      if (!byCode && !chapter) { chCode = topic + '-1'; chapter = tree.find(c => same(c.code, chCode)); }
      if (!chapter) {
        const t = topics.find(x => x.code === topic);
        chapter = { topic, code: chCode, name: KNOWN_NAMES[chCode.toUpperCase()] || (t ? t.name : topic), modules: [] };
        const last = tree.map(c => c.topic).lastIndexOf(topic);
        tree.splice(last < 0 ? tree.length : last + 1, 0, chapter);
      }
      const code = byCode ? raw : nextIn(chapter), name = String(w.name || '').trim() || suggestName(raw) || code;
      if (!taken(code)) {
        const at = chapter.modules.findIndex(x => x.code.localeCompare(code, 'en', { numeric: true, sensitivity: 'base' }) > 0);
        chapter.modules.splice(at < 0 ? chapter.modules.length : at, 0, { code, name });
        added.push({ raw, code, name, topic: chapter.topic, chapter: chapter.code, guessed: !known });
      }
      remap[raw] = code;
      const t = topics.find(x => x.code === chapter.topic);
      if (t && !t.active) { t.active = true; activated.push(t.code); }
    }
    return { tree, topics, remap, added, activated };
  }

  /** Is this unknown module more likely new than a slip for the suggested one? Slips: a code in one of the built-in chapters, or a title close to the suggestion. */
  function looksNew(raw, suggestion) {
    const s = String(raw).trim(); if (!suggestion) return true;
    if (isCode(s)) { const ch = s.slice(0, s.lastIndexOf('.')).toLowerCase(); return !TREE.some(c => c.code.toLowerCase() === ch || c.code.toLowerCase() === s.toLowerCase()); }
    return util.similarity(util.norm(s), util.norm(suggestion.name)) < 0.75;
  }
  /** Studied-up-to markers after a tree change: where the marker sat on a topic's last module (all studied), it moves to the new last one. */
  function keepStudied(studied, before, after) {
    const out = Object.assign({}, studied), last = (tree, t) => { const l = modules(tree, t); return l.length ? l[l.length - 1].code : ''; };
    for (const t of Object.keys(out)) if (out[t] && out[t] === last(before, t)) out[t] = last(after, t) || out[t];
    return out;
  }

  /** Set of module codes counted as studied: up to and including the marker within each topic. Topics with no marker are fully studied. */
  function studiedSet(settings) {
    const set = new Set();
    const topics = [...new Set(settings.tree.map(c => c.topic))];
    for (const t of topics) {
      const list = modules(settings.tree, t), marker = settings.studied && settings.studied[t];
      const idx = marker ? list.findIndex(x => x.code === marker) : -1;
      const upto = idx === -1 ? list.length - 1 : idx;
      list.slice(0, upto + 1).forEach(x => set.add(x.code));
    }
    return set;
  }

  /** Topic shares (0..1) from range midpoints, normalised to 100% across the given topics (default: all). */
  function topicShares(topics, onlyActive) {
    const list = topics.filter(t => !onlyActive || t.active);
    const mids = list.map(t => (Number(t.lo) + Number(t.hi)) / 2);
    const sum = mids.reduce((a, b) => a + b, 0) || 1;
    const out = {}; list.forEach((t, i) => { out[t.code] = mids[i] / sum; });
    return out;
  }

  return { TOPICS, TREE, WEIGHTS_VERIFIED, PACE_SEC, EXAM_QUESTIONS, MOCKS, PRACTICE_TARGET, LEITNER_DAYS, DIFFS, WHY, DEFAULT_SETTINGS, withDefaults, chapters, modules, moduleIndex, chapterOf, topicCode, suggestName, planModules, looksNew, keepStudied, studiedSet, topicShares };
});
