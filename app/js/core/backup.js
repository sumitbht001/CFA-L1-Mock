/* Backup format: one JSON file holding every store. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'backup', ['util'], function (util) {
  'use strict';
  const APP = 'CFA L1 Mock', FORMAT = 1;

  function make(data, reason) {
    const d = { questions: data.questions || [], qstats: data.qstats || [], attempts: data.attempts || [], kv: data.kv || [] };
    return { app: APP, format: FORMAT, created: new Date().toISOString(), reason: reason || 'manual', counts: { questions: d.questions.length, attempts: d.attempts.length, qstats: d.qstats.length }, data: d };
  }
  /** Validate a backup file's text. Returns {ok, error?, backup?}. */
  function parse(text) {
    let o;
    try { o = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return { ok: false, error: 'This file is not valid JSON.' }; }
    if (!o || o.app !== APP) return { ok: false, error: 'This is not a CFA L1 Mock backup.' };
    if (o.format > FORMAT) return { ok: false, error: 'This backup was made by a newer version of the app.' };
    const d = o.data || {};
    for (const s of ['questions', 'qstats', 'attempts', 'kv']) if (!Array.isArray(d[s])) return { ok: false, error: `The backup is missing its "${s}" list.` };
    for (const q of d.questions) if (!q || !q.id || !q.q || !q.module) return { ok: false, error: 'The backup contains a damaged question.' };
    return { ok: true, backup: o };
  }
  function fileName(date) {
    const d = date || new Date();
    return `cfa-l1-mock-backup-${util.dayKey(d)}-${util.pad(d.getHours())}${util.pad(d.getMinutes())}${util.pad(d.getSeconds())}.json`;
  }
  return { make, parse, fileName, APP, FORMAT };
});
