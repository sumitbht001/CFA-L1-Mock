/* Scoring, breakdowns, readiness and dashboard aggregates. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'scoring', ['util', 'config'], function (util, config) {
  'use strict';

  function chapterFor(tree, module) { const c = config.chapterOf(tree, module); return c ? { code: c.code, name: c.name, topic: c.topic } : { code: '?', name: 'Unassigned', topic: '?' }; }
  function moduleName(tree, code) { const m = config.moduleIndex(tree).get(code); return m ? m.name : code; }

  /**
   * att.items: [{qid, q (snapshot), ans, first, conf, timeMs, flagged}]
   * Blank answers score zero. Returns totals, by chapter, by module, answer changes and confidence buckets.
   */
  function scoreAttempt(att, tree) {
    const items = att.items || [], ch = new Map(), mo = new Map();
    let correct = 0, answered = 0, r2w = 0, w2r = 0, timeSum = 0;
    const conf = { sure: { right: 0, wrong: 0 }, unsure: { right: 0, wrong: 0 }, guess: { right: 0, wrong: 0 }, none: { right: 0, wrong: 0 } };
    const misses = [];
    items.forEach((it, i) => {
      const key = it.q.ans, ok = it.ans === key;
      if (it.ans) answered++;
      if (ok) correct++; else misses.push(i);
      if (it.first && it.ans && it.first !== it.ans) { if (it.first === key) r2w++; else if (it.ans === key) w2r++; }
      const bucket = conf[it.conf] || conf.none; bucket[ok ? 'right' : 'wrong']++;
      timeSum += it.timeMs || 0;
      const c = chapterFor(tree, it.q.module);
      const crow = ch.get(c.code) || { code: c.code, name: c.name, topic: c.topic, total: 0, correct: 0, timeMs: 0 };
      crow.total++; if (ok) crow.correct++; crow.timeMs += it.timeMs || 0; ch.set(c.code, crow);
      const mrow = mo.get(it.q.module) || { code: it.q.module, name: moduleName(tree, it.q.module), chapter: c.code, total: 0, correct: 0, timeMs: 0 };
      mrow.total++; if (ok) mrow.correct++; mrow.timeMs += it.timeMs || 0; mo.set(it.q.module, mrow);
    });
    const finish = r => Object.assign(r, { pct: util.pct(r.correct, r.total), avgSec: r.total ? Math.round(r.timeMs / r.total / 1000) : 0 });
    const order = new Map(config.modules(tree).map((m, i) => [m.code, i])), chOrder = new Map(tree.map((c, i) => [c.code, i]));
    return {
      total: items.length, answered, blank: items.length - answered, correct, pct: util.pct(correct, items.length),
      byChapter: [...ch.values()].map(finish).sort((a, b) => (chOrder.get(a.code) ?? 999) - (chOrder.get(b.code) ?? 999)),
      byModule: [...mo.values()].map(finish).sort((a, b) => (order.get(a.code) ?? 999) - (order.get(b.code) ?? 999)),
      changes: { rightToWrong: r2w, wrongToRight: w2r },
      confidence: conf, guessedRight: conf.guess.right,
      timeUsedMs: att.timeUsedMs != null ? att.timeUsedMs : timeSum,
      avgSec: items.length ? Math.round((att.timeUsedMs != null ? att.timeUsedMs : timeSum) / items.length / 1000) : 0,
      misses
    };
  }

  /** An attempt's results by subject (from scoreAttempt), in the order of config.subjects; each keeps its chapter rows. */
  function bySubject(sc, subjects) {
    const known = new Set(subjects.map(t => t.code)), out = [];
    for (const t of subjects.concat(sc.byChapter.filter(r => !known.has(r.topic)).map(r => ({ code: r.topic, name: r.name, chapters: [] })))) {
      if (out.some(x => x.code === t.code)) continue;
      const rows = sc.byChapter.filter(r => r.topic === t.code); if (!rows.length) continue;
      const sum = k => rows.reduce((a, r) => a + r[k], 0), total = sum('total'), correct = sum('correct');
      out.push({ code: t.code, name: t.name, total, correct, pct: util.pct(correct, total), avgSec: Math.round(sum('timeMs') / total / 1000), chapters: t.chapters.length > 1 ? rows : [] });
    }
    return out;
  }

  /**
   * Practice readiness: the range a 180-question exam made of questions like yours would probably score in, today.
   *
   * What counts: the first time a question is ever met, and only if that was in a session of a timed mock at least half
   * answered. A blank there is wrong, as in the exam. Retakes, drills and questions met before prove memory, not readiness, so
   * they are left out (o.skip: ids to leave out as well, such as questions reported for a wrong key). A question left blank in a
   * session that does not count, and never opened, is still new. Older answers fade: half the weight every READY.halfLifeDays.
   *
   * o.bank: the questions as they are now. An answer is marked with today's key, so correcting a wrong key corrects the range.
   *
   * The range has room for the luck of the sample and of the day (8 in 10 such exams). A subject with too few answers counts as
   * guessing (one in three) at the low end and as READY.high at the high end. No range until there is READY.minAnswers and
   * subjects worth READY.minShare of the exam.
   *
   * met(q): has this question been met before?
   * state: 'none' (no range yet) | 'early' (too wide to judge) | 'not' | 'close' | 'on', against the practice target.
   */
  const READY = { halfLifeDays: 42, minPerTopic: 8, minAnswers: 60, minShare: 0.5, wide: 20, z: 1.2816, guess: 1 / 3, high: 0.85 };
  /** Same text, small corrections aside. An id can be used again for a new question, for instance by a file that numbers its lines. */
  const sameStem = (a, b) => { if (a === b || a == null || b == null) return true; const x = util.norm(a), y = util.norm(b); return x === y || util.similarity(x, y) > 0.6; };
  /** The right letter among the choices as they were shown, by today's key; null when the choices have changed too much to say. */
  function keyNow(shown, now) {
    if (!now || !sameStem(shown.q, now.q)) return shown.ans;
    const want = util.norm(now[now.ans]), L = want && ['A', 'B', 'C'].filter(x => util.norm(shown[x]) === want);
    return L && L.length === 1 ? L[0] : now.ans === shown.ans ? shown.ans : null;
  }
  function readiness(attempts, settings, o) {
    o = o || {};
    const now = o.now || Date.now(), skip = o.skip || new Set(), tree = settings.tree, topicOf = new Map(config.modules(tree).map(m => [m.code, m.topic]));
    const shares = config.mockShares(settings.topics), left = { retakes: 0, drills: 0, repeats: 0, unfinished: 0, reported: 0, changed: 0 };
    const bank = new Map((o.bank || []).map(q => [q.id, q])), seen = new Map(), met = (id, q) => (seen.get(id) || []).some(x => sameStem(x, q && q.q));
    const byTopic = {}; for (const t of settings.topics) byTopic[t.code] = { n: 0, right: 0, w: 0, wRight: 0, pct: null, enough: false };
    let n = 0, lastAt = null, mocks = 0;
    for (const a of (attempts || []).filter(x => x.finished).sort((x, y) => x.finished - y.finished)) {
      const items = a.items || [], mock = config.isMock(a.kind) && a.timed;
      // The two sessions of a full mock are judged one by one: a missing second half does not spoil the first.
      const topic = it => topicOf.get(it.q.module) || it.q.topic, part = it => a.kind === 'full' && config.EXAM_SESSIONS[1].includes(topic(it)) ? 1 : 0;
      const half = [0, 1].map(k => { const l = items.filter(it => part(it) === k); return l.filter(it => it.ans).length * 2 >= l.length; });
      const w = Math.pow(0.5, Math.max(0, now - a.finished) / 86400000 / READY.halfLifeDays); let used = 0;
      for (const it of items) {
        const id = it.qid || it.q.id, counts = mock && half[part(it)], again = id != null && met(id, it.q), row = byTopic[topic(it)];
        if (id != null && !again && (counts || it.ans || it.timeMs)) seen.set(id, (seen.get(id) || []).concat([it.q.q]));
        if (!mock) { if (it.ans) left[a.kind === 'retake' ? 'retakes' : 'drills']++; continue; }
        if (!counts) { left.unfinished++; continue; }
        if (again) { left.repeats++; continue; }
        if (it.q.reported || (id != null && skip.has(id))) { left.reported++; continue; }
        const key = keyNow(it.q, bank.get(id)); if (!key) { left.changed++; continue; }
        if (!row) continue;
        const ok = it.ans === key; row.n++; row.w += w; if (ok) { row.right++; row.wRight += w; } n++; used++;
      }
      if (used) { mocks++; lastAt = a.finished; }
    }
    let cov = 0, sum = 0, covered = 0;
    for (const [t, r] of Object.entries(byTopic)) {
      if (r.n) r.pct = util.pct(r.right, r.n);
      r.enough = r.n >= READY.minPerTopic; if (!r.enough) continue;
      covered++; cov += shares[t] || 0; sum += (shares[t] || 0) * (r.wRight / r.w);
    }
    const out = { state: 'none', lo: null, hi: null, mid: null, n, mocks, lastAt, covered, topics: settings.topics.length, share: cov, byTopic, left, need: READY, met: q => met(q.id, q) };
    if (n < READY.minAnswers || cov < READY.minShare - 1e-9) return out;
    const mean = sum / cov, pull = Math.max(0.05, Math.min(0.95, mean)); let varEst = 0, varDay = 0;
    for (const [t, r] of Object.entries(byTopic)) {
      const sh = shares[t] || 0, p = r.enough ? (r.wRight + 2 * pull) / (r.w + 2) : pull;      // pulled a little to the average, so 8 of 8 is not "certain"
      varDay += sh * p * (1 - p) / config.EXAM_QUESTIONS; if (r.enough) varEst += sh * sh * p * (1 - p) / r.w;
    }
    const half = READY.z * Math.sqrt(varEst + varDay), pc = x => Math.round(Math.max(0, Math.min(1, x)) * 100), T = config.PRACTICE_TARGET;
    out.lo = pc(sum + (1 - cov) * READY.guess - half); out.hi = pc(sum + (1 - cov) * Math.max(mean, READY.high) + half); out.mid = Math.round(mean * 1000) / 10;
    out.state = out.lo >= T ? 'on' : out.hi < T ? 'not' : out.hi - out.lo > READY.wide ? 'early' : 'close';
    return out;
  }

  /** Answered questions per local day across all attempts (by answer time). */
  function perDay(attempts) {
    const m = new Map();
    for (const a of attempts) for (const it of a.items || []) if (it.ans && it.at) { const k = util.dayKey(it.at); m.set(k, (m.get(k) || 0) + 1); }
    return m;
  }
  /** Days in a row with at least one answered question, ending today (or yesterday if nothing yet today). */
  function streak(dayMap, today) {
    today = today || util.dayKey(); let d = dayMap.get(today) ? today : util.addDays(today, -1), n = 0;
    while (dayMap.get(d)) { n++; d = util.addDays(d, -1); }
    return n;
  }
  /** Accuracy per chapter per week for the last `weeks` weeks (oldest first). */
  function chapterTrend(attempts, tree, weeks, today) {
    today = today || util.dayKey(); weeks = weeks || 8;
    const start = util.addDays(today, -7 * weeks + 1), out = new Map(tree.map(c => [c.code, Array.from({ length: weeks }, () => ({ right: 0, total: 0 }))]));
    for (const a of attempts) for (const it of a.items || []) {
      if (!it.ans || !it.at) continue;
      const k = util.dayKey(it.at); if (k < start || k > today) continue;
      const w = Math.min(weeks - 1, Math.floor(util.daysBetween(start, k) / 7)), c = chapterFor(tree, it.q.module).code;
      if (!out.has(c)) continue; const cell = out.get(c)[w]; cell.total++; if (it.ans === it.q.ans) cell.right++;
    }
    return out;
  }
  /** Module accuracy from per-question stats (all modes). */
  function moduleStats(questions, stats, tree) {
    const st = stats instanceof Map ? stats : new Map(stats.map(s => [s.id, s])), out = new Map();
    for (const m of config.modules(tree)) out.set(m.code, { code: m.code, name: m.name, chapter: m.chapter, count: 0, answers: 0, right: 0, acc: null });
    for (const q of questions) { const r = out.get(q.module); if (!r) continue; r.count++; const s = st.get(q.id); if (s) { r.answers += s.seen; r.right += s.right; } }
    for (const r of out.values()) r.acc = r.answers ? r.right / r.answers : null;
    return out;
  }
  /** Questions, answers and accuracy over a list of module codes. tried: modules with at least one answer. */
  function sumModules(modStats, codes) {
    const rows = codes.map(c => modStats.get(c)).filter(Boolean), sum = k => rows.reduce((a, r) => a + r[k], 0);
    const answers = sum('answers'), right = sum('right');
    return { count: sum('count'), answers, right, tried: rows.filter(r => r.answers).length, acc: answers ? right / answers : null };
  }
  function weakest(modStats, studied, k, minAnswers) {
    return [...modStats.values()].filter(r => studied.has(r.code) && r.answers >= (minAnswers || 3)).sort((a, b) => a.acc - b.acc || b.answers - a.answers).slice(0, k || 5);
  }

  /**
   * Mistake mix: how the misses (wrong or blank) in finished attempts are tagged.
   * days: only attempts finished in the last `days` days, counting today (0 or omitted: all time).
   */
  function mistakeMix(attempts, days, today) {
    today = today || util.dayKey();
    const start = days ? util.addDays(today, -days + 1) : null;
    const counts = Object.fromEntries(config.WHY.map(w => [w.code, 0]));
    let total = 0, untagged = 0;
    for (const a of attempts || []) {
      if (!a.finished || (start && util.dayKey(a.finished) < start)) continue;
      for (const it of a.items || []) {
        if (it.ans === it.q.ans) continue;
        total++;
        if (it.why && Object.prototype.hasOwnProperty.call(counts, it.why)) counts[it.why]++; else untagged++;
      }
    }
    return { counts, total, untagged, tagged: total - untagged };
  }

  /**
   * Mistake log: one row per question ever missed, newest miss first. Each row points at its latest miss
   * (attemptId, idx) so it can be tagged there, counts all misses and their tags, and says whether a later
   * answer was right (fixed).
   */
  function missLog(attempts, stats) {
    const st = stats instanceof Map ? stats : new Map((stats || []).map(s => [s.id, s])), rows = new Map();
    const list = (attempts || []).filter(a => a.finished).sort((a, b) => b.created - a.created);
    for (const a of list) (a.items || []).forEach((it, idx) => {
      if (it.ans === it.q.ans) return;
      let r = rows.get(it.qid);
      if (!r) { r = { qid: it.qid, q: it.q, attemptId: a.id, idx, at: it.at || a.finished, ans: it.ans || null, why: it.why || null, misses: 0, tags: {} }; rows.set(it.qid, r); }
      r.misses++;
      if (it.why) r.tags[it.why] = (r.tags[it.why] || 0) + 1;
    });
    for (const r of rows.values()) { const s = st.get(r.qid); r.fixed = !!(s && s.last === 'right' && (s.lastSeen || 0) > r.at); }
    return [...rows.values()].sort((a, b) => b.at - a.at);
  }

  return { scoreAttempt, bySubject, readiness, perDay, streak, chapterTrend, moduleStats, sumModules, weakest, chapterFor, moduleName, mistakeMix, missLog };
});
