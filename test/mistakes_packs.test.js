// 1.1: mistake tags (stats and aggregates), the mistake log, and question packs (export -> import round trip).
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../app/js/core/scoring.js');
const srs = require('../app/js/core/srs.js');
const parser = require('../app/js/core/parser.js');
const config = require('../app/js/core/config.js');
const samples = require('../app/js/core/samples.js');
const util = require('../app/js/core/util.js');

const q = (id, module, ans) => ({ id, module, ans, q: 'Stem ' + id, A: 'a', B: 'b', C: 'c', why: 'w' });
const at = (y, m, d, h, min) => new Date(y, m - 1, d, h || 10, min || 0).getTime();
const TODAY = '2026-12-11';

test('srs.blank carries empty tag counts; applyWhy adds, moves and clears tags', () => {
  const b = srs.blank('q1');
  assert.deepEqual(b.whyCounts, {});
  assert.equal(b.lastWhy, null);

  let s = srs.applyWhy(undefined, 'q1', null, 'calc');
  assert.equal(s.id, 'q1');
  assert.deepEqual(s.whyCounts, { calc: 1 });
  assert.equal(s.lastWhy, 'calc');

  s = srs.applyWhy(s, 'q1', null, 'calc');
  assert.deepEqual(s.whyCounts, { calc: 2 }, 'a second miss tagged the same way');

  s = srs.applyWhy(s, 'q1', 'calc', 'concept');
  assert.deepEqual(s.whyCounts, { calc: 1, concept: 1 }, 'retagging moves one count');
  assert.equal(s.lastWhy, 'concept');

  s = srs.applyWhy(s, 'q1', 'concept', null);
  assert.deepEqual(s.whyCounts, { calc: 1 }, 'clearing removes the count and the empty key');
  assert.equal(s.lastWhy, null);
});

test('applyWhy keeps the spaced-repetition fields of an existing stat, including one saved by 1.0 without tag fields', () => {
  const old = { id: 'q2', seen: 3, right: 1, wrong: 2, guessed: 0, lastSeen: 5, last: 'wrong', lastConf: null, box: 1, due: '2026-12-12' };
  const s = srs.applyWhy(old, 'q2', null, 'misread');
  assert.equal(s.box, 1); assert.equal(s.due, '2026-12-12'); assert.equal(s.seen, 3);
  assert.deepEqual(s.whyCounts, { misread: 1 });
  assert.equal(old.whyCounts, undefined, 'does not mutate the input');
  const after = srs.applyAnswer(s, { id: 'q2', correct: true, conf: 'sure', mode: 'review', today: TODAY, now: 9 });
  assert.deepEqual(after.whyCounts, { misread: 1 }, 'answering again keeps the tag counts');
});

test('mistakeMix counts tagged and untagged misses in a time window, skipping right answers and unfinished attempts', () => {
  const atts = [
    { finished: at(2026, 12, 10), items: [
      { q: q('a', '1.0.2', 'A'), ans: 'B', why: 'calc' },
      { q: q('b', '1.0.2', 'A'), ans: 'A', why: 'calc' },          // right: ignored even if tagged
      { q: q('c', '1.0.3', 'B'), ans: null, why: 'rushed' },        // blank counts as a miss
      { q: q('d', '1.0.3', 'B'), ans: 'C' }                         // untagged
    ] },
    { finished: at(2026, 10, 1), items: [{ q: q('e', '1.4.1', 'A'), ans: 'C', why: 'concept' }] },   // outside 4 weeks
    { finished: null, items: [{ q: q('f', '1.4.1', 'A'), ans: 'C', why: 'concept' }] }              // unfinished
  ];
  const m4 = S.mistakeMix(atts, 28, TODAY);
  assert.equal(m4.total, 3); assert.equal(m4.tagged, 2); assert.equal(m4.untagged, 1);
  assert.deepEqual(m4.counts, { concept: 0, calc: 1, misread: 0, rushed: 1, careless: 0 });
  const all = S.mistakeMix(atts, 0, TODAY);
  assert.equal(all.total, 4); assert.equal(all.counts.concept, 1);
  assert.deepEqual(Object.keys(all.counts), config.WHY.map(w => w.code));
});

test('missLog: one row per missed question, newest miss first, pointing at its latest miss; fixed when answered right later', () => {
  const qa = q('a', '1.0.2', 'A'), qb = q('b', '1.0.3', 'B'), qc = q('c', '1.4.1', 'C');
  const atts = [
    { id: 'old', created: at(2026, 12, 1), finished: at(2026, 12, 1, 11), items: [
      { qid: 'a', q: qa, ans: 'B', at: at(2026, 12, 1, 10), why: 'concept' },
      { qid: 'b', q: qb, ans: 'B', at: at(2026, 12, 1, 10) }
    ] },
    { id: 'new', created: at(2026, 12, 5), finished: at(2026, 12, 5, 11), items: [
      { qid: 'c', q: qc, ans: 'A', at: at(2026, 12, 5, 10) },
      { qid: 'a', q: qa, ans: 'C', at: at(2026, 12, 5, 10, 30), why: 'calc' }
    ] }
  ];
  const stats = new Map([['a', { id: 'a', last: 'right', lastSeen: at(2026, 12, 8) }], ['c', { id: 'c', last: 'wrong', lastSeen: at(2026, 12, 5, 10) }]]);
  const rows = S.missLog(atts, stats);
  assert.deepEqual(rows.map(r => r.qid), ['a', 'c'], 'b was never missed; a is newest');
  const a = rows[0];
  assert.equal(a.attemptId, 'new'); assert.equal(a.idx, 1); assert.equal(a.why, 'calc');
  assert.equal(a.misses, 2); assert.deepEqual(a.tags, { calc: 1, concept: 1 });
  assert.equal(a.fixed, true, 'answered right after the latest miss');
  assert.equal(rows[1].fixed, false);
  assert.equal(rows[1].why, null);
});

test('question pack: exports question fields only, and imports back as N ready, then N duplicates', () => {
  const qs = samples.list(Date.now()).map((x, i) => i === 0 ? Object.assign({}, x, { note: 'my private note', flagged: true, reported: true }) : x);
  const text = parser.packText(qs);
  const lines = text.trim().split('\n');
  assert.equal(lines.length, qs.length);
  const first = JSON.parse(lines[0]);
  assert.equal(first.note, undefined, 'notes stay private');
  assert.equal(first.flagged, undefined); assert.equal(first.reported, undefined); assert.equal(first.created, undefined);
  for (const k of Object.keys(first)) assert.ok(parser.PACK_FIELDS.includes(k), k);

  const fresh = parser.parseImport(text, { tree: config.TREE, bank: [], now: Date.now() });
  assert.equal(fresh.errors.length, 0, JSON.stringify(fresh.errors));
  assert.equal(fresh.valid.length, qs.length);
  const back = fresh.valid.find(x => x.id === qs[1].id);
  assert.equal(back.q, qs[1].q); assert.equal(back.ans, qs[1].ans); assert.equal(back.why, qs[1].why);
  assert.equal(back.keys, qs[1].keys || '');

  const again = parser.parseImport(text, { tree: config.TREE, bank: fresh.valid.map(x => ({ id: x.id, q: x.q })), now: Date.now() });
  assert.equal(again.valid.length, 0);
  assert.equal(again.duplicates.length, qs.length);
});

test('question pack of nothing is just an empty line, and a missing "wrong" map is left out', () => {
  assert.equal(parser.packText([]), '\n');
  const line = JSON.parse(parser.packText([{ id: 'x', module: '1.0.2', q: 's', A: 'a', B: 'b', C: 'c', ans: 'A', why: 'w', wrong: {} }]).trim());
  assert.equal('wrong' in line, false);
  assert.equal(util.esc('<b>'), '&lt;b&gt;');
});
