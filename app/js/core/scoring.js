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

  /** Practice readiness: accuracy on timed questions only, weighted by topic exam weight across topics with data. */
  function readiness(attempts, settings) {
    const byTopic = new Map(); let n = 0;
    for (const a of attempts) {
      if (!a.timed || !a.finished) continue;
      for (const it of a.items) { const t = chapterFor(settings.tree, it.q.module).topic; const r = byTopic.get(t) || { right: 0, total: 0 }; r.total++; if (it.ans === it.q.ans) r.right++; byTopic.set(t, r); n++; }
    }
    if (!n) return { pct: null, n: 0, byTopic: {} };
    const shares = config.topicShares(settings.topics.filter(t => byTopic.has(t.code)));
    let est = 0; const out = {};
    for (const [t, r] of byTopic) { out[t] = { pct: util.pct(r.right, r.total), n: r.total }; est += (shares[t] || 0) * (r.right / r.total); }
    return { pct: Math.round(est * 1000) / 10, n, byTopic: out };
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
