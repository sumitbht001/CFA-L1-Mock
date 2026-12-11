/* Per-question stats and Leitner spaced repetition: wrong or guessed -> box 1 (due tomorrow), then 3, 7, 14 days. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'srs', ['util', 'config'], function (util, config) {
  'use strict';
  const DAYS = config.LEITNER_DAYS;

  function blank(id) { return { id, seen: 0, right: 0, wrong: 0, guessed: 0, lastSeen: 0, last: null, lastConf: null, box: null, due: null, whyCounts: {}, lastWhy: null }; }

  /** Move one mistake tag on a question's stats: `from` is the tag being replaced (or null), `to` the new one (or null to clear). */
  function applyWhy(stat, id, from, to) {
    const s = Object.assign(blank(id || (stat && stat.id)), stat || {});
    const c = Object.assign({}, s.whyCounts);
    if (from && c[from]) { c[from]--; if (!c[from]) delete c[from]; }
    if (to) c[to] = (c[to] || 0) + 1;
    s.whyCounts = c;
    if (to) s.lastWhy = to; else if (s.lastWhy === from) s.lastWhy = null;
    return s;
  }

  /**
   * Record one answered question. mode 'review' moves a correct, confident answer up a box;
   * a wrong or guessed answer in any mode puts the question in box 1, due tomorrow.
   */
  function applyAnswer(stat, a) {
    const s = Object.assign(blank(a.id || (stat && stat.id)), stat || {});
    const today = a.today || util.dayKey();
    s.seen++; if (a.correct) s.right++; else s.wrong++;
    if (a.conf === 'guess') s.guessed++;
    s.lastSeen = a.now || Date.now(); s.last = a.correct ? 'right' : 'wrong'; s.lastConf = a.conf || null;
    if (!a.correct || a.conf === 'guess') { s.box = 1; s.due = util.addDays(today, DAYS[0]); }
    else if (a.mode === 'review' && s.box) {
      if (s.box >= DAYS.length) { s.box = null; s.due = null; s.graduated = (s.graduated || 0) + 1; }
      else { s.box += 1; s.due = util.addDays(today, DAYS[s.box - 1]); }
    }
    return s;
  }

  function isDue(s, today) { return !!(s && s.box && s.due && s.due <= (today || util.dayKey())); }
  /** Ids due today or earlier, oldest due first. */
  function dueIds(stats, today, skip) {
    return stats.filter(s => isDue(s, today) && !(skip && skip.has(s.id))).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.box - b.box)).map(s => s.id);
  }
  function boxCounts(stats, today) {
    const c = { 1: 0, 2: 0, 3: 0, 4: 0, due: 0 };
    for (const s of stats) if (s.box) { c[s.box] = (c[s.box] || 0) + 1; if (isDue(s, today)) c.due++; }
    return c;
  }
  return { blank, applyAnswer, applyWhy, isDue, dueIds, boxCounts, DAYS };
});
