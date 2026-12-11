/* Shared helpers. Loaded as a plain script in the app (window.CFA.util) and via require() in tests. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'util', [], function () {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  /** Escape any value for use inside HTML text or attributes. */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]); }

  /** Normalise a stem for duplicate detection: case, punctuation, spacing and look-alike characters. */
  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[‘’“”]/g, '')
      .replace(/[−–—]/g, '-')
      .replace(/[^a-z0-9%$.\-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** cyrb53: fast, well-distributed 53-bit string hash. */
  function cyrb53(str, seed) {
    let h1 = 0xdeadbeef ^ (seed || 0), h2 = 0x41c6ce57 ^ (seed || 0);
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  /** Stable question id from the normalised stem. */
  function stemId(stem) { return 'q' + cyrb53(norm(stem)).toString(36); }

  function pad(n) { return String(n).padStart(2, '0'); }
  /** Local calendar day as YYYY-MM-DD (never UTC). */
  function dayKey(d) { d = d instanceof Date ? d : new Date(d == null ? Date.now() : d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDay(k) { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(k, n) { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); }
  function daysBetween(a, b) { return Math.round((parseDay(b) - parseDay(a)) / 86400000); }

  /** Seeded PRNG (mulberry32) so tests are repeatable. */
  function rng(seed) {
    let a = (seed == null ? Date.now() : seed) >>> 0;
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function shuffle(arr, rand) { rand = rand || Math.random; const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function levenshtein(a, b) {
    a = String(a); b = String(b);
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  /** 0..1 similarity, 1 = identical. */
  function similarity(a, b) { a = String(a).toLowerCase(); b = String(b).toLowerCase(); const m = Math.max(a.length, b.length) || 1; return 1 - levenshtein(a, b) / m; }

  function fmtClock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + ':' + pad(m) : m) + ':' + pad(r);
  }
  function pct(n, d) { return d ? Math.round((n / d) * 1000) / 10 : null; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid(prefix) { return (prefix || 'id') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  return { esc, norm, cyrb53, stemId, dayKey, parseDay, addDays, daysBetween, rng, shuffle, levenshtein, similarity, fmtClock, pct, clone, uid, pad };
});
