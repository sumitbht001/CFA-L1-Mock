/* The one editable config: topics, exam weights, the chapter -> module tree, exam timing and default settings.
   Topics other than QM start switched off; importing questions for one (or ticking it in Settings) switches it on. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'config', ['util'], function (util) {
  'use strict';

  // Exam weight ranges (% of the exam) for 2027 Level I, from CFA Institute's exam page as search results showed it in
  // December 2026. The page itself could not be opened from the build machine, so Settings asks for one check by eye.
  const TOPICS = [
    { code: 'ETH', name: 'Ethical and Professional Standards', lo: 10, hi: 15, active: false },
    { code: 'QM', name: 'Quantitative Methods', lo: 11, hi: 14, active: true },
    { code: 'ECO', name: 'Economics', lo: 6, hi: 9, active: false },
    { code: 'FSA', name: 'Financial Statement Analysis', lo: 11, hi: 14, active: false },
    { code: 'CF', name: 'Corporate Finance (formerly Corporate Issuers)', lo: 6, hi: 9, active: false },
    { code: 'EQ', name: 'Equity Investments', lo: 11, hi: 14, active: false },
    { code: 'FI', name: 'Fixed Income', lo: 11, hi: 14, active: false },
    { code: 'DER', name: 'Derivatives', lo: 6, hi: 9, active: false },
    { code: 'ALT', name: 'Alternative Investments', lo: 6, hi: 9, active: false },
    { code: 'PM', name: 'Portfolio Management', lo: 8, hi: 12, active: false }
  ];
  const WEIGHTS_VERIFIED = false;
  // Which topics each half of the exam covers, in exam order: the "Session" column of CFA Institute's 2027 topic weight table.
  const EXAM_SESSIONS = [['ETH', 'QM', 'ECO', 'FSA', 'CF'], ['EQ', 'FI', 'DER', 'ALT', 'PM']];
  // Ranges that shipped wrong before weightsVersion 2 (these are the 2026 ones). Stored settings still holding them are corrected once.
  const WEIGHTS_VERSION = 2, OLD_WEIGHTS = { DER: [5, 8], ALT: [7, 10] };

  const m = (code, name) => ({ code, name });
  const parts = (prefix, n, label) => Array.from({ length: n }, (_, i) => m(prefix + (i + 1), label + ' part ' + (i + 1)));
  /**
   * Every topic but QM (which follows the course's own lecture numbers) is one chapter holding CFA Institute's Level I
   * learning modules, in the order of the 2027 topic outline. Questions are tagged with these codes: add to the end of a
   * list, never renumber it.
   */
  const outline = (topic, name, titles) => ({ topic, code: topic + '-1', name, modules: titles.map((t, i) => m(`${topic}-1.${i + 1}`, t)) });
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
    { topic: 'QM', code: '1.9C', name: 'Big Data', modules: parts('1.9C.', 2, 'Intro to big data') },
    outline('ECO', 'Economics', [
      'The Firm and Market Structures', 'Understanding Business Cycles', 'Fiscal Policy', 'Monetary Policy', 'Introduction to Geopolitics',
      'International Trade', 'Capital Flows and the FX Market', 'Exchange Rate Calculations'
    ]),
    outline('FSA', 'Financial Statement Analysis', [
      'Introduction to Financial Statement Analysis', 'Analyzing Income Statements', 'Analyzing Balance Sheets', 'Analyzing Statements of Cash Flows I',
      'Analyzing Statements of Cash Flows II', 'Analysis of Inventories', 'Analysis of Long-Term Assets', 'Topics in Long-Term Liabilities and Equity',
      'Analysis of Income Taxes', 'Financial Reporting Quality', 'Financial Analysis Techniques', 'Introduction to Financial Statement Modeling'
    ]),
    outline('CF', 'Corporate Finance', [
      'Organizational Forms, Corporate Issuer Features, and Ownership', 'Investors and Other Stakeholders', 'Corporate Governance: Conflicts, Mechanisms, Risks, and Benefits',
      'Working Capital and Liquidity', 'Capital Investments and Capital Allocation', 'Capital Structure', 'Business Models'
    ]),
    outline('EQ', 'Equity Investments', [
      'Equity Instrument Features', 'Equity Jurisdictions, Classes, and the Voting Process', 'Equity Issuance and Trading', 'Sources of Equity Returns',
      'Introduction to Equity Valuation', 'Discounted Cash Flow (DCF) and Growth Models', 'Relative Value Equity Valuation Approaches',
      'Financial Statement Forecasting in Equity Valuation', 'Industry and Competitive Analysis', 'Company Analysis: Past, Present, and Future',
      'Equity Analyst Research Reports', 'The Capital Asset Pricing Model, Market Model, and Other Factor-Based Equity Models'
    ]),
    outline('FI', 'Fixed Income', [
      'Fixed-Income Instrument Features', 'Fixed-Income Cash Flows and Types', 'Fixed-Income Issuance and Trading', 'Fixed-Income Markets for Corporate Issuers',
      'Fixed-Income Markets for Government Issuers', 'Fixed-Income Bond Valuation: Prices and Yields', 'Yield and Yield Spread Measures for Fixed-Rate Bonds',
      'Yield and Yield Spread Measures for Floating-Rate Instruments', 'The Term Structure of Interest Rates: Spot, Par, and Forward Curves', 'Interest Rate Risk and Return',
      'Yield-Based Bond Duration Measures and Properties', 'Yield-Based Bond Convexity and Portfolio Properties', 'Curve-Based and Empirical Fixed-Income Risk Measures',
      'Credit Risk', 'Credit Analysis for Government Issuers', 'Credit Analysis for Corporate Issuers', 'Fixed-Income Securitization',
      'Asset-Backed Security (ABS) Instrument and Market Features', 'Mortgage-Backed Security (MBS) Instrument and Market Features'
    ]),
    outline('DER', 'Derivatives', [
      'Derivative Instrument and Derivative Market Features', 'Forward Commitment and Contingent Claim Features and Instruments',
      'Derivative Benefits, Risks, and Issuer and Investor Uses', 'Arbitrage, Replication, and the Cost of Carry in Pricing Derivatives',
      'Pricing and Valuation of Forward Contracts and for an Underlying with Varying Maturities', 'Pricing and Valuation of Futures Contracts',
      'Pricing and Valuation of Interest Rates and Other Swaps', 'Pricing and Valuation of Options', 'Option Replication Using Put–Call Parity',
      'Valuing a Derivative Using a One-Period Binomial Model'
    ]),
    outline('ALT', 'Alternative Investments', [
      'Alternative Investment Features, Methods, and Structures', 'Alternative Investment Performance and Returns', 'Investments in Private Capital: Equity and Debt',
      'Real Estate and Infrastructure', 'Natural Resources', 'Hedge Funds', 'Introduction to Digital Assets'
    ]),
    outline('PM', 'Portfolio Management', [
      'Portfolio Risk and Return: Part I', 'Portfolio Risk and Return: Part II', 'Portfolio Management: An Overview',
      'Basics of Portfolio Planning and Construction', 'The Behavioral Biases of Individuals', 'Introduction to Risk Management'
    ]),
    outline('ETH', 'Ethical and Professional Standards', [
      'Ethics and Trust in the Investment Profession', 'Code of Ethics and Standards of Professional Conduct', 'Guidance for Standard I: Professionalism',
      'Guidance for Standard II: Integrity of Capital Markets', 'Guidance for Standard III: Duties to Clients', 'Guidance for Standard IV: Duties to Employers',
      'Guidance for Standard V: Investment Analysis, Recommendations, and Actions', 'Guidance for Standard VI: Conflicts of Interest',
      'Guidance for Standard VII: Responsibilities as a CFA Institute Member or CFA Candidate', 'Application of the Code and Standards: Level I'
    ])
  ];
  const TREE_VERSION = 2;           // 2: every topic has built-in modules (1.4.0). Stored trees from before get them once.

  const PACE_SEC = 90;              // 270 minutes / 180 questions
  const EXAM_QUESTIONS = 180;
  // Quant keeps its own two kinds, because attempts and saved setups from before 1.6 use them. The other subjects share two.
  const MOCKS = {
    quant: { label: 'Quant mock', n: 22, minutes: 33, topic: 'QM' },
    long: { label: 'Long Quant mock', n: 45, minutes: 67.5, topic: 'QM' },
    subject: { label: 'Subject mock', n: 22, minutes: 33 },
    subjectLong: { label: 'Long subject mock', n: 45, minutes: 67.5 },
    full: { label: 'Full mock', n: 180, sessions: 2, perSession: 90, minutesPerSession: 135, breakMinutes: 30 }
  };
  const isMock = kind => Object.prototype.hasOwnProperty.call(MOCKS, kind);
  /** Which kind of mock covers one subject, short or long. */
  const subjectMock = (topic, long) => topic === MOCKS.quant.topic ? (long ? 'long' : 'quant') : (long ? 'subjectLong' : 'subject');
  /** The one subject a finished mock (or a saved setup) covers; null for the full mock and for anything that is not a mock. */
  const mockTopic = (kind, cfg) => isMock(kind) ? MOCKS[kind].topic || (cfg && cfg.topic) || null : null;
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

  const ACCENTS = [['coral', 'Coral'], ['blue', 'Blue']];

  const DEFAULT_SETTINGS = {
    examDate: '2027-05-15',
    studied: { QM: '1.9C.2' },       // studied-up-to marker per topic (everything studied by default)
    dailyGoal: 30,
    bankTarget: 15,
    topics: TOPICS,
    weightsVerified: WEIGHTS_VERIFIED,
    weightsVersion: WEIGHTS_VERSION,
    tree: TREE,
    treeVersion: TREE_VERSION,
    timer: { drillTimer: false, reveal: 'each', hideMockTimer: false },
    theme: 'auto',
    accent: 'coral',                  // colour theme: coral or blue; separate from light and dark
    reminder: { on: false, time: '19:00' },
    savedConfigs: [],
    openSubjects: [],                 // subjects left open on Home (heatmap and bank coverage)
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
    else if ((s.treeVersion || 1) < TREE_VERSION) { const tree = addBuiltIns(out.tree); out.studied = keepStudied(out.studied, out.tree, tree); out.tree = tree; }
    out.treeVersion = TREE_VERSION;
    if (!Array.isArray(out.topics) || !out.topics.length) out.topics = util.clone(TOPICS);
    else { // keep any topic added to the code later
      for (const t of TOPICS) if (!out.topics.find(x => x.code === t.code)) out.topics.push(util.clone(t));
      if ((s.weightsVersion || 1) < WEIGHTS_VERSION) for (const t of out.topics) {
        const old = OLD_WEIGHTS[t.code]; if (!old || Number(t.lo) !== old[0] || Number(t.hi) !== old[1]) continue;   // a range someone edited stays theirs
        const now = TOPICS.find(x => x.code === t.code); t.lo = now.lo; t.hi = now.hi;
      }
    }
    out.weightsVersion = WEIGHTS_VERSION;
    if (!ACCENTS.some(a => a[0] === out.accent)) out.accent = 'coral';
    return out;
  }

  /**
   * A stored tree plus the built-in chapters it predates. A topic that already has chapters keeps them as they are; only a
   * chapter holding nothing but built-in modules (made by an import) is filled up to the whole list.
   */
  function addBuiltIns(tree) {
    const out = util.clone(tree), rank = new Map(TREE.map((c, i) => [c.topic, i]));
    const codes = new Set(out.flatMap(c => [c.code, ...c.modules.map(x => x.code)]));
    for (const c of TREE) {
      if (c.topic === 'QM') continue;
      const own = chapters(out, c.topic);
      if (own.length === 1 && own[0].code === c.code && own[0].modules.every(x => c.modules.some(y => y.code === x.code && y.name === x.name))) own[0].modules = util.clone(c.modules);
      if (own.length || codes.has(c.code) || c.modules.some(x => codes.has(x.code))) continue;
      const at = out.findIndex(x => (rank.has(x.topic) ? rank.get(x.topic) : Infinity) > rank.get(c.topic));
      out.splice(at < 0 ? out.length : at, 0, util.clone(c));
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
  /**
   * The exam's subjects in Settings order, each with its chapters and modules. Home, Drill, the menus and results all list
   * these, so every subject shows whether or not it has questions yet.
   */
  function subjects(s) {
    const codes = s.topics.map(t => t.code), extra = [...new Set(s.tree.map(c => c.topic))].filter(t => !codes.includes(t)).map(code => ({ code, name: code, active: false }));
    return s.topics.concat(extra).map(t => {
      const chs = chapters(s.tree, t.code);
      return { code: t.code, name: t.name.replace(/\s*\(formerly .*\)$/, ''), active: !!t.active, chapters: chs, modules: chs.flatMap(c => c.modules) };
    });
  }
  function moduleIndex(tree) { const map = new Map(); for (const mm of modules(tree)) map.set(mm.code, mm); return map; }
  function chapterOf(tree, code) { const c = tree.find(ch => ch.modules.some(x => x.code === code)); return c || null; }

  // Built-in names by code, for modules a question file asks for after they were removed from the tree (see planModules).
  const KNOWN_NAMES = Object.fromEntries(TREE.flatMap(c => [c, ...c.modules]).map(x => [x.code.toUpperCase(), x.name]));
  // Other names question files use for a topic: CFA Institute's 2027 names, the older ones and everyday short forms.
  const TOPIC_ALIASES = {
    ETH: ['Ethics'], QM: ['Quant', 'Quants'], FSA: ['Financial Reporting and Analysis', 'FRA'], CF: ['Corporate Finance', 'Corporate Issuers', 'CI'],
    EQ: ['Equities', 'Equity'], DER: ['Derivatives and Risk Management'], ALT: ['Alternatives', 'AI'], PM: ['Portfolio Construction']
  };
  const isCode = s => /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+)+$/i.test(s);
  /** Topic code for a topic code or name ("pm", "Portfolio Management", "Portfolio Construction"), or '' if it isn't one of the exam's topics. */
  function topicCode(raw, topics) {
    const s = String(raw == null ? '' : raw).trim(); if (!s) return '';
    const t = (topics || TOPICS).find(x => x.code.toLowerCase() === s.toLowerCase() || [x.name, ...(TOPIC_ALIASES[x.code] || [])].some(n => util.norm(n) === util.norm(s)));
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
    const mids = list.map(t => Math.max(0, (Number(t.lo) + Number(t.hi)) / 2 || 0));
    if (!mids.some(x => x > 0)) mids.fill(1);   // no weights at all: equal parts, as the mock does
    const sum = mids.reduce((a, b) => a + b, 0);
    const out = {}; list.forEach((t, i) => { out[t.code] = mids[i] / sum; });
    return out;
  }

  /** Full-mock shares (0..1): each session is half of the exam, split over its own topics by range midpoint. */
  function mockShares(topics) {
    return Object.assign({}, ...EXAM_SESSIONS.map(codes => {
      const sh = topicShares(topics.filter(t => codes.includes(t.code)));
      return Object.fromEntries(Object.entries(sh).map(([code, x]) => [code, x / EXAM_SESSIONS.length]));
    }));
  }

  return { TOPICS, EXAM_SESSIONS, TREE, WEIGHTS_VERIFIED, PACE_SEC, EXAM_QUESTIONS, MOCKS, isMock, subjectMock, mockTopic, PRACTICE_TARGET, LEITNER_DAYS, DIFFS, WHY, ACCENTS, DEFAULT_SETTINGS, TREE_VERSION, withDefaults, chapters, modules, subjects, moduleIndex, chapterOf, topicCode, suggestName, planModules, looksNew, keepStudied, studiedSet, topicShares, mockShares };
});
