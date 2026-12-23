const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../app/js/core/assemble.js');
const config = require('../app/js/core/config.js');
const util = require('../app/js/core/util.js');

function bank(perModule, tree) {
  const out = [];
  for (const m of config.modules(tree || config.TREE)) for (let i = 0; i < perModule; i++) out.push({ id: `${m.code}-${i}`, topic: m.topic, module: m.code, diff: i % 3 === 0 ? 'warm' : 'exam', q: `${m.code} q${i}`, A: 'a', B: 'b', C: 'c', ans: 'A', why: 'w' });
  return out;
}
const settings = (over) => Object.assign(config.withDefaults(), over || {});
const chapterOf = code => config.chapterOf(config.TREE, code).code;

test('allocate: proportional, at least one each, sums to total', () => {
  const b = [{ key: 'a', weight: 6 }, { key: 'b', weight: 1 }, { key: 'c', weight: 1 }, { key: 'd', weight: 4 }];
  const r = A.allocate(10, b);
  assert.equal([...r.values()].reduce((x, y) => x + y, 0), 10);
  for (const v of r.values()) assert.ok(v >= 1);
  assert.ok(r.get('a') > r.get('d') && r.get('d') > r.get('b'));
  const small = A.allocate(2, b);
  assert.equal(small.get('a') + small.get('d'), 2);
});

test('Quant mock: 22 questions, every studied chapter covered, proportional to module count, no repeats', () => {
  const qs = bank(4), s = settings();
  const r = A.assembleMock({ questions: qs, stats: [], settings: s, n: 22, rand: util.rng(1) });
  assert.equal(r.items.length, 22);
  assert.equal(new Set(r.items.map(q => q.id)).size, 22, 'no repeats');
  assert.equal(r.shortfall.length, 0);
  const per = new Map(); r.items.forEach(q => per.set(chapterOf(q.module), (per.get(chapterOf(q.module)) || 0) + 1));
  assert.equal(per.size, 12, 'all 12 chapters');
  for (const v of per.values()) assert.ok(v >= 1);
  // 1.0 has 6 of 41 modules -> 22*6/41 = 3.2; 1.2 has 1 -> 0.54 -> raised to 1
  assert.equal(per.get('1.0'), 3);
  assert.equal(per.get('1.2'), 1);
  const alloc = Object.fromEntries(r.alloc.map(x => [x.chapter, x.want]));
  assert.equal(Object.values(alloc).reduce((a, b) => a + b, 0), 22);
});

test('Long Quant mock: 45 questions with no repeats', () => {
  const r = A.assembleMock({ questions: bank(4), stats: [], settings: settings(), n: 45, rand: util.rng(2) });
  assert.equal(r.items.length, 45);
  assert.equal(new Set(r.items.map(q => q.id)).size, 45);
});

test('studied-up-to marker limits mocks to modules up to that point', () => {
  const s = settings({ studied: { QM: '1.4.3' } });
  const r = A.assembleMock({ questions: bank(5), stats: [], settings: s, n: 22, rand: util.rng(3) });
  const studied = config.studiedSet(s);
  assert.equal(r.items.length, 22);
  for (const q of r.items) assert.ok(studied.has(q.module), q.module + ' should be studied');
  assert.deepEqual([...new Set(r.alloc.map(a => a.chapter))], ['1.0', '1.1', '1.2', '1.3', '1.4']);
  assert.ok(!r.items.some(q => q.module.startsWith('1.5')));
});

test('shortfall is reported per chapter when the bank is thin', () => {
  const qs = bank(4).filter(q => !(chapterOf(q.module) === '1.0' && q.id !== '1.0.1-0'));
  const r = A.assembleMock({ questions: qs, stats: [], settings: settings(), n: 22, rand: util.rng(4) });
  const sf = r.shortfall.find(x => x.chapter === '1.0');
  assert.ok(sf);
  assert.equal(sf.want, 3);
  assert.equal(sf.got, 1);
  assert.equal(sf.have, 1);
  assert.equal(r.items.length, 20);
});

test('unseen first, then least recently seen; reported questions are excluded', () => {
  const qs = bank(3).filter(q => q.module === '1.5.1');
  const stats = [{ id: '1.5.1-0', seen: 2, right: 1, lastSeen: 100 }, { id: '1.5.1-1', seen: 1, right: 1, lastSeen: 50 }];
  const ordered = A.byPriority(qs, stats, util.rng(5)).map(q => q.id);
  assert.deepEqual(ordered, ['1.5.1-2', '1.5.1-1', '1.5.1-0']);
  qs[2].reported = true;
  const r = A.pickDrill({ questions: qs, stats, settings: settings(), scope: { type: 'modules', modules: ['1.5.1'] }, count: 10, order: 'unseen', rand: util.rng(5) });
  assert.deepEqual(r.items.map(q => q.id), ['1.5.1-1', '1.5.1-0']);
});

test('weakest-first drills use studied modules only and put weak modules first', () => {
  const s = settings({ studied: { QM: '1.1.6' } });
  const qs = bank(3);
  const stats = [{ id: '1.1.1-0', seen: 4, right: 0, last: 'wrong', lastSeen: 1 }, { id: '1.0.1-0', seen: 4, right: 4, last: 'right', lastSeen: 1 }, { id: '1.6.1-0', seen: 4, right: 0, last: 'wrong', lastSeen: 1 }];
  const r = A.pickDrill({ questions: qs, stats, settings: s, scope: { type: 'chapters', chapters: ['1.0', '1.1', '1.6'] }, count: 5, order: 'weakest', rand: util.rng(6) });
  assert.equal(r.items[0].id, '1.1.1-0');
  assert.ok(!r.items.some(q => q.module.startsWith('1.6')), 'locked modules excluded');
});

test('chapter mix spreads across the chapter\'s modules; difficulty filter applies', () => {
  const r = A.pickDrill({ questions: bank(6), stats: [], settings: settings(), scope: { type: 'mix', chapters: ['1.0'] }, count: 12, order: 'unseen', rand: util.rng(7) });
  const per = new Map(); r.items.forEach(q => per.set(q.module, (per.get(q.module) || 0) + 1));
  assert.equal(per.size, 6);
  for (const v of per.values()) assert.equal(v, 2);
  const w = A.pickDrill({ questions: bank(6), stats: [], settings: settings(), scope: { type: 'chapters', chapters: ['1.0'] }, diff: 'warm', count: 50, order: 'random', rand: util.rng(8) });
  assert.ok(w.items.every(q => q.diff === 'warm'));
  assert.equal(w.items.length, 12);
  assert.equal(w.shortfall, 38);
});

test('full mock: 180 questions by topic weight in two sessions of 90', () => {
  const tree = config.TREE, s = settings({ topics: config.TOPICS.map(t => Object.assign({}, t, { active: true })) });
  const r = A.assembleFull({ questions: bank(30, tree), stats: [], settings: s, rand: util.rng(9) });
  assert.equal(r.items.length, 180);
  assert.equal(new Set(r.items.map(q => q.id)).size, 180);
  assert.equal(r.sessions[0].length, 90);
  assert.equal(r.sessions[1].length, 90);
  const shares = config.topicShares(s.topics);
  for (const t of s.topics) {
    const n = r.items.filter(q => q.topic === t.code).length;
    assert.ok(Math.abs(n - 180 * shares[t.code]) <= 1, `${t.code}: ${n} vs ${(180 * shares[t.code]).toFixed(1)}`);
  }
});

test('subject mock: works for all ten subjects, only that subject, spread over its modules', () => {
  const s = settings(), qs = bank(6);
  for (const t of config.subjects(s)) {
    const r = A.assembleMock({ questions: qs, stats: [], settings: s, n: 22, topic: t.code, rand: util.rng(5) });
    assert.equal(r.items.length, 22, t.code);
    assert.ok(r.items.every(q => q.topic === t.code), t.code + ' only');
    assert.equal(new Set(r.items.map(q => q.id)).size, 22);
    assert.deepEqual(r.modules.map(m => m.module), t.modules.map(m => m.code));
    assert.equal(r.modules.reduce((a, m) => a + m.got, 0), 22);
    if (t.chapters.length === 1) { const g = r.modules.map(m => m.got); assert.ok(Math.max(...g) - Math.min(...g) <= 1, t.code + ' evenly spread'); }
  }
});

test('subject mock: a thin bank gives what it has and shows which modules are empty', () => {
  const qs = bank(5).filter(q => q.module === 'PM-1.1' || q.module === 'PM-1.2');
  const r = A.assembleMock({ questions: qs, stats: [], settings: settings(), n: 22, topic: 'PM', rand: util.rng(6) });
  assert.equal(r.items.length, 10);
  assert.equal(r.shortfall.length, 1);
  assert.deepEqual(r.modules.map(m => m.have), [5, 5, 0, 0, 0, 0]);
});
