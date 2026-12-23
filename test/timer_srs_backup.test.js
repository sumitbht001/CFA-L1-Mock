const test = require('node:test');
const assert = require('node:assert/strict');
require('fake-indexeddb/auto');
const T = require('../app/js/core/timer.js');
const srs = require('../app/js/core/srs.js');
const backup = require('../app/js/core/backup.js');
const db = require('../app/js/core/db.js');
const samples = require('../app/js/core/samples.js');
const util = require('../app/js/core/util.js');

function fakeClock() { const c = { t: 0, now: () => c.t, fns: [], every: fn => { c.fns.push(fn); return () => { c.fns = c.fns.filter(f => f !== fn); }; } }; c.advance = ms => { c.t += ms; c.fns.slice().forEach(f => f()); }; return c; }

test('timer: warnings at 30, 10 and 5 minutes, then auto-submit exactly once at zero', () => {
  const c = fakeClock(), warns = [], ticks = []; let submitted = 0;
  const cd = T.createCountdown({ totalMs: 33 * 60000, now: c.now, every: c.every, onWarn: m => warns.push(m), onTick: r => ticks.push(r), onExpire: () => submitted++ });
  cd.start();
  c.advance(2 * 60000); assert.deepEqual(warns, []);
  c.advance(60000); assert.deepEqual(warns, [30]);
  c.advance(20 * 60000); assert.deepEqual(warns, [30, 10]);
  c.advance(5 * 60000); assert.deepEqual(warns, [30, 10, 5]);
  assert.equal(submitted, 0);
  c.advance(5 * 60000); assert.equal(submitted, 1, 'auto-submits at zero');
  assert.equal(cd.isExpired(), true);
  assert.equal(c.fns.length, 0, 'loop stopped');
  cd.tick(); c.advance(60000); assert.equal(submitted, 1, 'never twice');
  assert.equal(cd.remaining(), 0);
});

test('timer: pause keeps the remaining time; resumed mocks do not re-fire old warnings', () => {
  const c = fakeClock(), warns = [];
  const cd = T.createCountdown({ totalMs: 20 * 60000, now: c.now, every: c.every, onWarn: m => warns.push(m) });
  cd.start(); c.advance(5 * 60000); cd.pause();
  c.t += 60 * 60000; // an hour passes while paused
  assert.equal(cd.remaining(), 15 * 60000);
  cd.start(); c.advance(5 * 60000); assert.deepEqual(warns, [10]);
  const resumed = T.createCountdown({ totalMs: 33 * 60000, remainingMs: 8 * 60000, now: c.now, every: c.every, onWarn: m => warns.push(m) });
  resumed.start(); c.advance(4 * 60000);
  assert.deepEqual(warns, [10, 5], 'the 30 and 10 minute warnings had already passed');
});

test('timer: pace indicator', () => {
  const total = 33 * 60000;
  assert.equal(T.pace(total, total - 6 * 60000, 1, 22).text, '3 questions behind pace');
  assert.equal(T.pace(total, total - 3 * 60000, 2, 22).text, 'On pace');
  assert.equal(T.pace(total, total - 90000, 2, 22).text, '1 ahead of pace');
  assert.equal(T.pace(total, total - 3 * 60000, 1, 22).text, '1 question behind pace');
});

test('spaced repetition: wrong -> due tomorrow, then 3, 7, 14 days, then graduates', () => {
  const today = '2026-12-06';
  let s = srs.applyAnswer(null, { id: 'q1', correct: false, mode: 'drill', today, now: 1 });
  assert.deepEqual([s.box, s.due, s.seen, s.wrong], [1, '2026-12-07', 1, 1]);
  assert.equal(srs.isDue(s, today), false); assert.equal(srs.isDue(s, '2026-12-07'), true);
  s = srs.applyAnswer(s, { correct: true, conf: 'sure', mode: 'review', today: '2026-12-07' });
  assert.deepEqual([s.box, s.due], [2, '2026-12-10']);
  s = srs.applyAnswer(s, { correct: true, conf: 'unsure', mode: 'review', today: '2026-12-10' });
  assert.deepEqual([s.box, s.due], [3, '2026-12-17']);
  s = srs.applyAnswer(s, { correct: true, mode: 'review', today: '2026-12-17' });
  assert.deepEqual([s.box, s.due], [4, '2026-12-31']);
  s = srs.applyAnswer(s, { correct: true, mode: 'review', today: '2026-12-31' });
  assert.deepEqual([s.box, s.due, s.graduated], [null, null, 1]);
});

test('spaced repetition: guessed-right enters review; a miss resets; outside review a correct answer leaves the box', () => {
  const today = '2026-12-06';
  let g = srs.applyAnswer(null, { id: 'g', correct: true, conf: 'guess', mode: 'mock', today });
  assert.deepEqual([g.box, g.due, g.guessed], [1, '2026-12-07', 1]);
  let s = { id: 's', seen: 3, right: 3, wrong: 0, box: 3, due: '2026-12-09' };
  assert.deepEqual([srs.applyAnswer(s, { correct: true, mode: 'drill', today }).box], [3]);
  assert.deepEqual([srs.applyAnswer(s, { correct: false, mode: 'review', today }).box], [1]);
  const stats = [{ id: 'a', box: 2, due: '2026-12-05' }, { id: 'b', box: 1, due: '2026-12-06' }, { id: 'c', box: 1, due: '2026-12-08' }, { id: 'd', box: null }];
  assert.deepEqual(srs.dueIds(stats, today), ['a', 'b']);
  assert.equal(srs.boxCounts(stats, today).due, 2);
});

test('backup and restore round trip through IndexedDB', async () => {
  db.open('roundtrip-' + Date.now());
  const qs = samples.list(5);
  const stats = [srs.applyAnswer(null, { id: qs[0].id, correct: false, today: '2026-12-06', now: 7 })];
  const attempt = { id: 'att1', kind: 'quant', created: 1, finished: 2, timed: true, items: [{ qid: qs[0].id, q: qs[0], ans: 'B', first: 'C', conf: 'sure', timeMs: 4000, at: 3 }] };
  await db.putMany('questions', qs); await db.putMany('qstats', stats); await db.put('attempts', attempt);
  await db.setKV('settings', { examDate: '2027-05-15', studied: { QM: '1.4.3' } });
  await db.setKV('session', { kind: 'quant', idx: 4 });
  const before = await db.exportAll();
  const text = JSON.stringify(backup.make(before, 'test'));
  // wipe, then restore
  await db.replaceAll({});
  assert.equal((await db.getAll('questions')).length, 0);
  const parsed = backup.parse(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.backup.counts.questions, 12);
  await db.replaceAll(parsed.backup.data);
  const after = await db.exportAll();
  const sortById = a => a.slice().sort((x, y) => String(x.id || x.key).localeCompare(String(y.id || y.key)));
  for (const s of Object.keys(db.STORES)) assert.deepEqual(sortById(after[s]), sortById(before[s]), s + ' restored exactly');
  assert.equal((await db.getKV('settings')).studied.QM, '1.4.3');
});

test('backup validation rejects other files', () => {
  assert.equal(backup.parse('not json').ok, false);
  assert.match(backup.parse('{"app":"Other"}').error, /not a CFA L1 Mock backup/);
  assert.match(backup.parse(JSON.stringify({ app: 'CFA L1 Mock', format: 1, data: { questions: [] } })).error, /missing its "qstats"/);
  assert.match(backup.fileName(new Date(2026, 11, 6, 9, 5, 7)), /^cfa-l1-mock-backup-2026-12-06-090507\.json$/);
});

test('samples: twelve, one per Quant chapter, unique ids, valid keys', () => {
  const config = require('../app/js/core/config.js');
  const list = samples.list();
  assert.equal(list.length, 12);
  assert.equal(new Set(list.map(q => q.id)).size, 12);
  assert.deepEqual([...new Set(list.map(q => config.chapterOf(config.TREE, q.module).code))], config.chapters(config.TREE, 'QM').map(c => c.code));
  for (const q of list) { assert.ok(['A', 'B', 'C'].includes(q.ans)); assert.equal(q.source, 'sample'); assert.ok(!q.wrong[q.ans]); }
  assert.equal(util.esc(list[9].q).includes('&#39;'), true);
});
