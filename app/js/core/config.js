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

  return { TOPICS, TREE, WEIGHTS_VERIFIED, PACE_SEC, EXAM_QUESTIONS, MOCKS, PRACTICE_TARGET, LEITNER_DAYS, DIFFS, WHY, DEFAULT_SETTINGS, withDefaults, chapters, modules, moduleIndex, chapterOf, studiedSet, topicShares };
});
