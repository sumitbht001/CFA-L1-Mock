/* Drill selection and mock assembly. Pure functions: questions + stats + settings in, question list out. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'assemble', ['util', 'config'], function (util, config) {
  'use strict';

  const statMap = stats => (stats instanceof Map ? stats : new Map((stats || []).map(s => [s.id, s])));

  /** Unseen first, then least recently seen; random among ties. */
  function byPriority(qs, stats, rand) {
    const st = statMap(stats), tie = new Map(qs.map(q => [q.id, (rand || Math.random)()]));
    return qs.slice().sort((a, b) => {
      const sa = st.get(a.id), sb = st.get(b.id), ua = !sa || !sa.seen, ub = !sb || !sb.seen;
      if (ua !== ub) return ua ? -1 : 1;
      const la = sa ? sa.lastSeen || 0 : 0, lb = sb ? sb.lastSeen || 0 : 0;
      return la !== lb ? la - lb : tie.get(a.id) - tie.get(b.id);
    });
  }

  function moduleAccuracy(questions, stats) {
    const st = statMap(stats), out = new Map();
    for (const q of questions) {
      const m = out.get(q.module) || { module: q.module, answers: 0, right: 0, count: 0, seenQ: 0 };
      m.count++; const s = st.get(q.id);
      if (s && s.seen) { m.answers += s.seen; m.right += s.right; m.seenQ++; }
      out.set(q.module, m);
    }
    for (const m of out.values()) m.acc = m.answers ? m.right / m.answers : null;
    return out;
  }

  /** Weakest first: modules by accuracy (lowest first, no-data last); inside a module, last-wrong, then unseen, then oldest. */
  function byWeakness(qs, stats, rand) {
    const st = statMap(stats), acc = moduleAccuracy(qs, st), base = byPriority(qs, st, rand), pos = new Map(base.map((q, i) => [q.id, i]));
    const key = q => { const a = acc.get(q.module).acc; return a == null ? 2 : a; };
    const rank = q => { const s = st.get(q.id); if (s && s.last === 'wrong') return 0; if (s && s.lastConf === 'guess') return 1; if (!s || !s.seen) return 2; return 3; };
    return qs.slice().sort((a, b) => key(a) - key(b) || rank(a) - rank(b) || pos.get(a.id) - pos.get(b.id));
  }

  function eligible(questions, f) {
    return questions.filter(q => !q.reported && (!f.modules || f.modules.has(q.module)) && (!f.diff || f.diff === 'any' || q.diff === f.diff) && (!f.skip || !f.skip.has(q.id)));
  }

  /** Pick up to `want` from a pool, spreading across modules: each round takes the best remaining question of every module. */
  function spreadPick(pool, want, stats, rand, orderFn) {
    const ordered = (orderFn || byPriority)(pool, stats, rand), queues = new Map();
    for (const q of ordered) { if (!queues.has(q.module)) queues.set(q.module, []); queues.get(q.module).push(q); }
    const rankOf = new Map(ordered.map((q, i) => [q.id, i])), out = [];
    while (out.length < want) {
      const round = [];
      for (const qu of queues.values()) if (qu.length) round.push(qu.shift());
      if (!round.length) break;
      round.sort((a, b) => rankOf.get(a.id) - rankOf.get(b.id));
      for (const q of round) { if (out.length >= want) break; out.push(q); }
    }
    return out;
  }

  /** Split `total` across buckets in proportion to weight, at least one each (largest remainder). */
  function allocate(total, buckets) {
    const res = new Map(); buckets.forEach(b => res.set(b.key, 0));
    if (total <= 0 || !buckets.length) return res;
    buckets = buckets.map(b => ({ key: b.key, weight: Math.max(0, Number(b.weight) || 0) }));   // a negative or unreadable weight counts as none
    if (total < buckets.length) { buckets.slice().sort((a, b) => b.weight - a.weight).slice(0, total).forEach(b => res.set(b.key, 1)); return res; }
    if (!buckets.some(b => b.weight > 0)) buckets.forEach(b => { b.weight = 1; });   // no weights at all: equal parts
    const W = buckets.reduce((a, b) => a + b.weight, 0);
    const rows = buckets.map(b => { const quota = total * b.weight / W; return { key: b.key, quota, n: Math.max(1, Math.floor(quota)), frac: quota - Math.floor(quota) }; });
    let sum = rows.reduce((a, r) => a + r.n, 0);
    rows.slice().sort((a, b) => b.frac - a.frac || b.quota - a.quota).forEach(r => { if (sum < total) { r.n++; sum++; } });
    while (sum > total) { const r = rows.filter(x => x.n > 1).sort((a, b) => (a.n - a.quota) < (b.n - b.quota) ? 1 : -1)[0]; if (!r) break; r.n--; sum--; }
    rows.forEach(r => res.set(r.key, r.n));
    return res;
  }

  /**
   * Drill. scope: {type:'chapters'|'modules'|'mix', chapters:[], modules:[]}; order: 'unseen'|'weakest'|'random'.
   * Weakest-first drills only use studied modules.
   */
  function pickDrill(o) {
    const tree = o.settings.tree, rand = o.rand || Math.random, sc = o.scope || { type: 'chapters', chapters: [] };
    let mods;
    if (sc.type === 'modules') mods = new Set(sc.modules || []);
    else { const chs = new Set(sc.chapters || []); mods = new Set(config.modules(tree).filter(m => chs.has(m.chapter)).map(m => m.code)); }
    if (o.order === 'weakest') { const st = config.studiedSet(o.settings); mods = new Set([...mods].filter(m => st.has(m))); }
    const pool = eligible(o.questions, { modules: mods, diff: o.diff, skip: o.skip });
    let items;
    if (sc.type === 'mix') items = util.shuffle(spreadPick(pool, o.count, o.stats, rand, o.order === 'weakest' ? byWeakness : o.order === 'random' ? (qs) => util.shuffle(qs, rand) : byPriority), rand);
    else if (o.order === 'weakest') items = byWeakness(pool, o.stats, rand).slice(0, o.count);
    else if (o.order === 'random') items = util.shuffle(pool, rand).slice(0, o.count);
    else items = byPriority(pool, o.stats, rand).slice(0, o.count);
    return { items, available: pool.length, shortfall: Math.max(0, o.count - items.length) };
  }

  /** Studied chapters of a topic with the studied module codes in each. */
  function studiedChapters(settings, topic) {
    const st = config.studiedSet(settings);
    return config.chapters(settings.tree, topic).map(c => ({ code: c.code, name: c.name, topic: c.topic, modules: c.modules.map(m => m.code).filter(m => st.has(m)) })).filter(c => c.modules.length);
  }

  function fillChapters(chs, want, questions, stats, rand, used) {
    const alloc = allocate(want, chs.map(c => ({ key: c.code, weight: c.modules.length })));
    const rows = [], items = [];
    for (const c of chs) {
      const pool = eligible(questions, { modules: new Set(c.modules), skip: used });
      const n = alloc.get(c.code), got = spreadPick(pool, n, stats, rand);
      got.forEach(q => used.add(q.id)); items.push(...got);
      rows.push({ chapter: c.code, name: c.name, topic: c.topic, want: n, got: got.length, have: pool.length });
    }
    return { rows, items };
  }

  /**
   * Subject mock: n questions over the studied chapters of one subject (default Quant), by module count, at least one per chapter.
   * Inside a chapter the questions are spread over its modules; `modules` says how many each module gave and has.
   */
  function assembleMock(o) {
    const rand = o.rand || Math.random, used = new Set();
    const chs = studiedChapters(o.settings, o.topic || 'QM');
    const { rows, items } = fillChapters(chs, o.n, o.questions, o.stats, rand, used);
    const shortfall = rows.filter(r => r.got < r.want);
    const tally = qs => qs.reduce((m, q) => m.set(q.module, (m.get(q.module) || 0) + 1), new Map()), got = tally(items), have = tally(eligible(o.questions, {}));
    const modules = chs.flatMap(c => c.modules).map(m => ({ module: m, got: got.get(m) || 0, have: have.get(m) || 0 }));
    return { items: util.shuffle(items, rand), alloc: rows, modules, shortfall, wanted: o.n };
  }

  /**
   * Full mock: two sessions of 90, each on its own five topics as in the exam. A session's 90 are shared out by topic weight
   * (range midpoints) among those five only, so no topic crosses the break. A session short of questions stays short.
   */
  function assembleFull(o) {
    const rand = o.rand || Math.random, used = new Set(), M = config.MOCKS.full;
    const tAlloc = new Map(), rows = [];
    const sessions = config.EXAM_SESSIONS.map(codes => {
      const topics = codes.map(c => o.settings.topics.find(t => t.code === c)).filter(Boolean), items = [];
      const alloc = allocate(M.perSession, topics.map(t => ({ key: t.code, weight: Number(t.lo) + Number(t.hi) })));
      for (const t of topics) {
        const chs = studiedChapters(o.settings, t.code), want = alloc.get(t.code);
        tAlloc.set(t.code, want);
        if (!chs.length) { rows.push({ chapter: t.code, name: t.name, topic: t.code, want, got: 0, have: 0 }); continue; }
        const r = fillChapters(chs, want, o.questions, o.stats, rand, used);
        rows.push(...r.rows); items.push(...util.shuffle(r.items, rand));
      }
      return items;
    });
    return { sessions, items: [].concat(...sessions), alloc: rows, topicAlloc: tAlloc, shortfall: rows.filter(r => r.got < r.want), wanted: M.n };
  }

  return { byPriority, byWeakness, moduleAccuracy, eligible, spreadPick, allocate, pickDrill, studiedChapters, assembleMock, assembleFull };
});
