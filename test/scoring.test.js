const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../app/js/core/scoring.js');
const config = require('../app/js/core/config.js');
const util = require('../app/js/core/util.js');

const tree = config.TREE;
const q = (module, ans) => ({ module, ans, q: 'x', A: 'a', B: 'b', C: 'c', why: 'w' });
const day = new Date(2026, 11, 6, 10).getTime();

test('scores an attempt with chapter and module breakdowns, blanks, changes and confidence', () => {
  const att = {
    timeUsedMs: 10 * 60000,
    items: [
      { q: q('1.0.2', 'A'), ans: 'A', first: 'A', conf: 'sure', timeMs: 60000 },
      { q: q('1.0.3', 'B'), ans: 'C', first: 'B', conf: 'unsure', timeMs: 120000 },   // right -> wrong
      { q: q('1.0.3', 'C'), ans: 'C', first: 'A', conf: 'guess', timeMs: 90000 },     // wrong -> right, guessed
      { q: q('1.4.1', 'A'), ans: null, first: null, conf: null, timeMs: 30000 },       // blank
      { q: q('1.4.1', 'B'), ans: 'B', first: 'B', conf: null, timeMs: 60000 }
    ]
  };
  const r = S.scoreAttempt(att, tree);
  assert.equal(r.total, 5);
  assert.equal(r.correct, 3);
  assert.equal(r.answered, 4);
  assert.equal(r.blank, 1);
  assert.equal(r.pct, 60);
  assert.deepEqual(r.changes, { rightToWrong: 1, wrongToRight: 1 });
  assert.equal(r.guessedRight, 1);
  assert.deepEqual(r.misses, [1, 3]);
  const ch = Object.fromEntries(r.byChapter.map(c => [c.code, c]));
  assert.equal(ch['1.0'].total, 3); assert.equal(ch['1.0'].correct, 2); assert.equal(ch['1.0'].pct, 66.7);
  assert.equal(ch['1.0'].avgSec, 90);
  assert.equal(ch['1.4'].pct, 50);
  const mo = Object.fromEntries(r.byModule.map(m => [m.code, m]));
  assert.equal(mo['1.0.3'].correct, 1);
  assert.equal(mo['1.0.3'].name, 'TVM: different compounding frequencies');
  assert.deepEqual(r.byModule.map(m => m.code), ['1.0.2', '1.0.3', '1.4.1']);
  assert.equal(r.timeUsedMs, 600000);
  assert.equal(r.avgSec, 120);
});

test('readiness uses timed, finished attempts only and reports the question count', () => {
  const s = config.withDefaults();
  const attempts = [
    { timed: true, finished: 1, items: [{ q: q('1.0.2', 'A'), ans: 'A' }, { q: q('1.0.2', 'B'), ans: 'A' }, { q: q('1.1.1', 'A'), ans: 'A' }, { q: q('1.1.1', 'C'), ans: null }] },
    { timed: false, finished: 1, items: [{ q: q('1.0.2', 'A'), ans: 'A' }] },
    { timed: true, finished: 0, items: [{ q: q('1.0.2', 'A'), ans: 'A' }] }
  ];
  const r = S.readiness(attempts, s);
  assert.equal(r.n, 4);
  assert.equal(r.pct, 50);
  assert.equal(S.readiness([], s).pct, null);
});

test('questions per day and streaks use local days', () => {
  const at = d => day - d * 86400000;
  const attempts = [{ items: [{ q: q('1.0.2', 'A'), ans: 'A', at: at(0) }, { q: q('1.0.2', 'A'), ans: 'B', at: at(1) }, { q: q('1.0.2', 'A'), ans: 'A', at: at(2) }, { q: q('1.0.2', 'A'), ans: 'A', at: at(4) }, { q: q('1.0.2', 'A'), ans: null, at: at(3) }] }];
  const m = S.perDay(attempts);
  const today = util.dayKey(day);
  assert.equal(m.get(today), 1);
  assert.equal(S.streak(m, today), 3);
  assert.equal(S.streak(m, util.addDays(today, 1)), 3, 'nothing yet today still counts the run up to yesterday');
});

test('module stats and weakest modules respect the studied set', () => {
  const qs = [{ id: 'a', module: '1.0.2' }, { id: 'b', module: '1.0.3' }, { id: 'c', module: '1.6.1' }];
  const stats = [{ id: 'a', seen: 4, right: 3 }, { id: 'b', seen: 5, right: 1 }, { id: 'c', seen: 5, right: 0 }];
  const ms = S.moduleStats(qs, stats, tree);
  assert.equal(ms.get('1.0.3').acc, 0.2);
  const s = config.withDefaults({ studied: { QM: '1.5.1' } });
  const w = S.weakest(ms, config.studiedSet(s), 5, 3);
  assert.deepEqual(w.map(x => x.code), ['1.0.3', '1.0.2']);
});

test('results by subject: chapters add up under their subject, in exam order', () => {
  const it = (module, ok) => ({ q: { module, ans: 'A' }, ans: ok ? 'A' : 'B', timeMs: 60000 });
  const sc = S.scoreAttempt({ items: [it('1.0.2', true), it('1.4.1', false), it('1.4.2', true), it('FI-1.14', true), it('ETH-1.5', false), it('gone', true)] }, tree);
  const rows = S.bySubject(sc, config.subjects(config.withDefaults()));
  assert.deepEqual(rows.map(r => [r.code, r.correct, r.total, r.chapters.map(c => c.code).join()]), [['ETH', 0, 1, ''], ['QM', 2, 3, '1.0,1.4'], ['FI', 1, 1, ''], ['?', 1, 1, '']]);
  assert.equal(rows[1].avgSec, 60); assert.equal(Math.round(rows[1].pct), 67);
});

test('module totals for a subject', () => {
  const ms = S.moduleStats([{ id: 'a', module: 'FI-1.1' }, { id: 'b', module: 'FI-1.1' }, { id: 'c', module: 'FI-1.2' }], [{ id: 'a', seen: 4, right: 3 }], tree);
  assert.deepEqual(S.sumModules(ms, ['FI-1.1', 'FI-1.2', 'nope']), { count: 3, answers: 4, right: 3, tried: 1, acc: 0.75 });
  assert.equal(S.sumModules(ms, ['FI-1.2']).acc, null);
});
