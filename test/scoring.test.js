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

// ---- readiness: only first tries in timed mocks, as a range
const DAY = 86400000, NOW = new Date(2027, 3, 1, 10).getTime(), RS = config.withDefaults();
const TOPIC_MOD = Object.fromEntries(RS.topics.map(t => [t.code, config.modules(RS.tree).find(m => m.topic === t.code).code]));
let uniq = 0;
/** n questions on one topic, the first `right` of them right; ids are new unless given a prefix. */
const paper = (t, n, right, prefix) => Array.from({ length: n }, (_, i) => ({ qid: prefix ? prefix + i : 'u' + (++uniq), q: q(TOPIC_MOD[t], 'A'), ans: i < right ? 'A' : 'B' }));
const FULL = { ETH: 22, QM: 21, ECO: 13, FSA: 21, CF: 13, EQ: 23, FI: 23, DER: 13, ALT: 13, PM: 18 };
const att = (kind, items, daysAgo, more) => Object.assign({ kind, timed: true, finished: NOW - (daysAgo || 0) * DAY, items }, more);
const fullMock = (share, daysAgo) => att('full', Object.entries(FULL).flatMap(([t, n]) => paper(t, n, Math.round(n * share))), daysAgo);
const ready = (list, skip) => S.readiness(list, RS, { now: NOW, skip });

test('readiness: nothing to go on gives no range', () => {
  const r = ready([]);
  assert.deepEqual([r.state, r.lo, r.hi, r.n, r.covered, r.topics], ['none', null, null, 0, 0, 10]);
});

test('readiness: one subject alone never becomes a score for the whole exam', () => {
  const r = ready([att('quant', paper('QM', 22, 20)), att('long', paper('QM', 45, 43))]);
  assert.equal(r.n, 67); assert.equal(r.covered, 1); assert.equal(r.state, 'none'); assert.equal(r.lo, null);
  assert.equal(r.byTopic.QM.pct, 94, 'the subject itself still shows its own result');
});

test('readiness: a full mock gives a range around its result', () => {
  const r = ready([fullMock(0.6)]);
  assert.equal(r.n, 180); assert.equal(r.covered, 10);
  assert.ok(r.lo < r.mid && r.mid < r.hi, JSON.stringify(r)); assert.ok(r.mid > 58 && r.mid < 62, r.mid);
  assert.ok(r.hi - r.lo >= 8 && r.hi - r.lo <= 16, `${r.lo}-${r.hi}`); assert.equal(r.state, 'not');
});

test('readiness: the words follow the range against the practice target', () => {
  assert.equal(ready([fullMock(0.5)]).state, 'not');
  assert.equal(ready([fullMock(0.7)]).state, 'close');
  assert.equal(ready([fullMock(0.88)]).state, 'on');
  const on = ready([fullMock(0.88)]), not = ready([fullMock(0.5)]);
  assert.ok(on.lo >= config.PRACTICE_TARGET); assert.ok(not.hi < config.PRACTICE_TARGET);
});

test('readiness: retakes, drills and questions met before change nothing', () => {
  const first = fullMock(0.5, 5), missed = first.items.filter(it => it.ans !== 'A').map(it => Object.assign({}, it, { ans: 'A' }));
  const base = ready([first]), r = ready([
    first, att('retake', missed, 4), att('retake', missed, 3),
    att('drill', paper('QM', 60, 60), 3), att('drill', paper('ETH', 40, 40), 2, { timed: false }),
    att('full', first.items.map(it => Object.assign({}, it, { ans: 'A' })), 1)      // the same paper again, now known by heart
  ]);
  assert.deepEqual([r.lo, r.hi, r.mid, r.n], [base.lo, base.hi, base.mid, base.n]);
  assert.deepEqual(r.left, { retakes: missed.length * 2, drills: 100, repeats: 180, unfinished: 0, reported: 0 });
});

test('readiness: a question first met in a drill does not count when a mock asks it later', () => {
  const drill = att('drill', paper('QM', 10, 10, 'same'), 3, { timed: false });
  const r = ready([drill, att('quant', paper('QM', 22, 22, 'same'), 1)]);
  assert.equal(r.byTopic.QM.n, 12); assert.equal(r.left.repeats, 10);
  const other = ready([att('quant', paper('QM', 22, 22, 'same'), 3), Object.assign(drill, { finished: NOW })]);
  assert.equal(other.byTopic.QM.n, 22, 'met in the mock first: that try counts');
});

test('readiness: a blank counts as wrong, a mock left mostly blank does not count at all', () => {
  const blank = (items, k) => items.map((it, i) => i < k ? Object.assign({}, it, { ans: null }) : it);
  const r = ready([att('quant', blank(paper('QM', 22, 22), 4))]);
  assert.equal(r.byTopic.QM.n, 22); assert.equal(r.byTopic.QM.right, 18);
  const quit = ready([att('quant', blank(paper('QM', 22, 22), 15))]);
  assert.equal(quit.n, 0); assert.equal(quit.left.unfinished, 22);
  assert.equal(ready([att('quant', paper('QM', 22, 22), 0, { finished: 0 })]).n, 0, 'an open mock');
  assert.equal(ready([att('quant', paper('QM', 22, 22), 0, { timed: false })]).n, 0, 'an untimed mock');
});

test('readiness: questions reported for a wrong key are left out', () => {
  const m = fullMock(0.6), skip = new Set(m.items.slice(0, 7).map(it => it.qid)), r = ready([m], skip);
  assert.equal(r.n, 173); assert.equal(r.left.reported, 7);
});

test('readiness: recent mocks weigh more, old ones widen the range', () => {
  const better = ready([fullMock(0.45, 120), fullMock(0.75, 2)]);
  assert.ok(better.mid > 68, 'four months ago hardly counts: ' + better.mid);
  const fresh = ready([fullMock(0.7, 0)]), stale = ready([fullMock(0.7, 90)]);
  assert.equal(fresh.mid, stale.mid); assert.ok(stale.hi - stale.lo > fresh.hi - fresh.lo);
});

test('readiness: subjects not tested yet pull the low end down and are named as missing', () => {
  const half = ['ETH', 'QM', 'ECO', 'FSA', 'CF'], r = ready([att('full', half.flatMap(t => paper(t, FULL[t], Math.round(FULL[t] * 0.8))))]);
  assert.equal(r.covered, 5); assert.equal(r.state, 'early'); assert.ok(r.lo < 60 && r.hi > 78, `${r.lo}-${r.hi}`);
  assert.equal(ready([att('full', ['ETH', 'QM', 'ECO', 'CF'].flatMap(t => paper(t, 30, 24)))]).state, 'none', 'under half of the exam');
  assert.equal(ready([att('full', Object.keys(FULL).flatMap(t => paper(t, 7, 7)))]).state, 'none', 'seven a subject is too few');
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
