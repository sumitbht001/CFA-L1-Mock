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
  assert.deepEqual(r.left, { retakes: missed.length * 2, drills: 100, repeats: 180, unfinished: 0, reported: 0, changed: 0 });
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

test('readiness: correcting a wrong key corrects the range', () => {
  const m = fullMock(0.8); m.items.forEach((it, i) => { it.q = { id: it.qid, module: it.q.module, topic: it.q.topic, q: 'Question number ' + i + ' ' + it.qid, A: 'one ' + i, B: 'two ' + i, C: 'three ' + i, ans: 'A' }; });
  const bank = m.items.map(it => Object.assign({}, it.q)), at = b => S.readiness([m], RS, { now: NOW, bank: b });
  const base = at(bank), misses = new Set(m.items.filter(it => it.ans === 'B').slice(0, 20).map(it => it.qid));
  const fixed = at(bank.map(q => misses.has(q.id) ? Object.assign({}, q, { ans: 'B' }) : q));
  assert.ok(fixed.mid > base.mid + 9, base.mid + ' to ' + fixed.mid); assert.equal(fixed.n, 180);
  const swapped = at(bank.map(q => Object.assign({}, q, { A: q.C, C: q.A, ans: 'C' })));
  assert.deepEqual([swapped.mid, swapped.n], [base.mid, 180], 'the same choices in another order');
  const typo = at(bank.map(q => Object.assign({}, q, { q: q.q + '?', A: q.A + ' %' }))); assert.equal(typo.mid, base.mid, 'a corrected word');
  const rebuilt = at(bank.map((q, i) => i ? q : Object.assign({}, q, { A: 'new', B: 'newer', C: 'newest', ans: 'C' }))); assert.equal(rebuilt.left.changed, 1); assert.equal(rebuilt.n, 179);
  const reused = at(bank.map((q, i) => i ? q : { id: q.id, q: 'Something else entirely, under a number that was used before', A: 'x', B: 'y', C: 'z', ans: 'C' })); assert.deepEqual([reused.mid, reused.n], [base.mid, 180], 'an id used again for another question');
});

test('readiness: a mock opened for a look does not use up its questions', () => {
  const paper1 = fullMock(0.75, 1), look = att('full', paper1.items.map((it, i) => Object.assign({}, it, i < 5 ? { timeMs: 40000 } : { ans: null, timeMs: 0 })), 2);
  const r = ready([look, paper1]); assert.equal(r.n, 175); assert.equal(r.left.repeats, 5); assert.equal(r.left.unfinished, 180);
  assert.ok(r.met(Object.assign({ id: paper1.items[9].qid }, paper1.items[9].q))); assert.ok(!r.met({ id: 'never' }));
});

test('readiness: each session of a full mock is judged by itself', () => {
  const m = fullMock(0.75), second = config.EXAM_SESSIONS[1];
  m.items.forEach(it => { if (second.includes(it.q.topic) || second.some(t => TOPIC_MOD[t] === it.q.module)) it.ans = null; });
  const r = ready([m]); assert.equal(r.n, 90); assert.equal(r.left.unfinished, 90); assert.equal(r.covered, 5); assert.notEqual(r.state, 'not');
  const two = ready([att('full', second.flatMap(t => paper(t, 18, 14)))]); assert.notEqual(two.state, 'none', 'session 2 alone is half the exam');
});

test('readiness: untested subjects keep the range open at both ends, and nothing is ever certain', () => {
  const weak = ready([att('full', config.EXAM_SESSIONS[0].flatMap(t => paper(t, 18, 11)))]);
  assert.ok(weak.hi >= 70 && weak.state === 'early', JSON.stringify([weak.lo, weak.hi, weak.state]));
  const all = ready([att('full', Object.keys(FULL).flatMap(t => paper(t, 8, 8)))]); assert.ok(all.lo < 100, all.lo + '-' + all.hi); assert.equal(all.state, 'on');
});

test('readiness: a reported question stays out after it is deleted; a reused id is a new question', () => {
  const m = fullMock(0.6); m.items[0].q.reported = true; assert.equal(ready([m]).left.reported, 1);
  const ask = (text, d) => att('quant', paper('QM', 22, 15, 'n').map((it, i) => Object.assign(it, { q: Object.assign({}, it.q, { q: text + ' number ' + i }) })), d);
  assert.equal(ready([ask('What is the present value of the annuity', 5), ask('Which hypothesis test suits two dependent samples', 1)]).byTopic.QM.n, 44);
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
