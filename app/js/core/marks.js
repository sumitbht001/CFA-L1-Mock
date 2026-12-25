/* Highlighter marks on a piece of text: sorted, non-overlapping [from, to) character ranges. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'marks', ['util'], function (util) {
  'use strict';
  /** Keep only sensible ranges, sorted, with touching ones joined. */
  function tidy(list) {
    const out = [];
    for (const [a, b] of (list || []).filter(r => r && r[0] >= 0 && r[1] > r[0]).slice().sort((x, y) => x[0] - y[0])) {
      const last = out[out.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
    }
    return out;
  }
  const add = (list, from, to) => tidy((list || []).concat([[from, to]]));
  const remove = (list, from, to) => tidy(tidy(list).flatMap(([a, b]) => [[a, Math.min(b, from)], [Math.max(a, to), b]]));
  /** Is all of from..to highlighted already? */
  const covers = (list, from, to) => tidy(list).some(([a, b]) => a <= from && b >= to);
  /** The text, escaped, with <mark> around the ranges. Line breaks count as one letter, as the browser counts them. */
  function html(text, list) {
    const s = String(text == null ? '' : text).replace(/\r\n?/g, '\n'); let at = 0, out = '';
    for (const [a, b] of tidy(list)) { if (a >= s.length) break; out += util.esc(s.slice(at, a)) + '<mark>' + util.esc(s.slice(a, b)) + '</mark>'; at = Math.min(b, s.length); }
    return out + util.esc(s.slice(at));
  }
  return { tidy, add, remove, covers, html };
});
