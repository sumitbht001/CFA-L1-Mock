'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../app/js/core/config.js');
const prompt = require('../app/js/core/prompt.js');
const util = require('../app/js/core/util.js');

const quant = () => util.clone(config.chapters(config.TREE, 'QM'));
const codes = (tree, topic) => config.modules(tree, topic).map(m => m.code);
const summary = tree => tree.filter(c => c.topic !== 'QM').map(c => c.code).join();

test('built-in modules: every topic has its list, codes are unique and follow the outline', () => {
  const n = Object.fromEntries(config.TOPICS.map(t => [t.code, config.modules(config.TREE, t.code).length]));
  delete n.QM;   // Quant follows the course's lecture numbers; CFA Institute counts 11 learning modules there
  assert.deepEqual(n, { ETH: 10, ECO: 8, FSA: 12, CF: 7, EQ: 12, FI: 19, DER: 10, ALT: 7, PM: 6 });
  assert.equal(Object.values(n).reduce((a, b) => a + b, 0) + 11, 102, 'the 2027 Level I curriculum has 102 learning modules');
  const all = config.modules(config.TREE);
  assert.equal(new Set(all.map(m => m.code)).size, all.length);
  assert.equal(new Set(all.map(m => util.norm(m.name))).size, all.length, 'no two modules share a name, so a title finds one module');
  for (const c of config.TREE) if (c.topic !== 'QM') c.modules.forEach((m, i) => assert.equal(m.code, `${c.topic}-1.${i + 1}`));
  assert.deepEqual(config.TOPICS.filter(t => t.active).map(t => t.code), ['QM'], 'a new install starts with Quant only');
});

test('upgrade: a stored tree from before gets the other topics once, and nothing it had changes', () => {
  const tree = quant(); tree[0].name = 'My TVM'; tree[1].modules.pop();
  const s = { tree, studied: { QM: '1.4.1' }, topics: util.clone(config.TOPICS), dailyGoal: 12 }, before = JSON.stringify(s);
  const out = config.withDefaults(s);
  assert.equal(JSON.stringify(s), before, 'input untouched');
  assert.deepEqual(out.tree.slice(0, tree.length), tree);
  assert.equal(summary(out.tree), 'ECO-1,FSA-1,CF-1,EQ-1,FI-1,DER-1,ALT-1,PM-1,ETH-1');
  assert.deepEqual([out.studied, out.dailyGoal, out.treeVersion], [{ QM: '1.4.1' }, 12, config.TREE_VERSION]);
  assert.deepEqual(out.topics, s.topics, 'no topic is switched on by itself');
  // chapters removed later stay removed
  out.tree = out.tree.filter(c => c.topic !== 'ALT');
  assert.equal(summary(config.withDefaults(out).tree), 'ECO-1,FSA-1,CF-1,EQ-1,FI-1,DER-1,PM-1,ETH-1');
});

test('upgrade: chapters made by hand or by an import are kept; one made only of built-in modules is completed', () => {
  const pm = { topic: 'PM', code: 'PM-1', name: 'Portfolio Management', modules: [{ code: 'PM-1.2', name: 'Portfolio Risk and Return: Part II' }, { code: 'PM-1.1', name: 'Portfolio Risk and Return: Part I' }] };
  const fsa = { topic: 'FSA', code: 'FSA-1', name: 'FSA', modules: [{ code: 'FSA-1.1', name: 'Analyzing Balance Sheets' }] };
  const eq = { topic: 'EQ', code: 'E1', name: 'Mine', modules: [{ code: 'E1.1', name: 'Shares' }] };
  const eco = { topic: 'QM', code: 'X', name: 'Odd one', modules: [{ code: 'ECO-1.2', name: 'Taken' }] };
  const out = config.withDefaults({ tree: [...quant(), eco, pm, fsa, eq], studied: { QM: '', PM: 'PM-1.1', FSA: 'FSA-1.1' } });
  assert.deepEqual(codes(out.tree, 'PM'), codes(config.TREE, 'PM'));
  assert.equal(out.studied.PM, 'PM-1.6', 'fully studied before, fully studied after');
  assert.deepEqual(out.tree.find(c => c.topic === 'FSA'), fsa); assert.equal(out.studied.FSA, 'FSA-1.1');
  assert.deepEqual(config.chapters(out.tree, 'EQ'), [eq]);
  assert.equal(config.chapters(out.tree, 'ECO').length, 0, 'a code that is already taken is never used twice');
  const all = codes(out.tree); assert.equal(new Set(all).size, all.length);
  assert.equal(config.modules(out.tree, 'FI').length, 19);
});

test('Ask Claude names the module\'s own topic', () => {
  const ask = module => prompt.askForMore({ tree: config.TREE, module, count: 5 });
  assert.match(ask('FI-1.11'), /practice questions for Fixed Income, module FI-1\.11 "Yield-Based Bond Duration Measures and Properties"/);
  assert.match(ask('FI-1.11'), /"topic":"FI","module":"FI-1\.11"/);
  assert.doesNotMatch(ask('CF-1.6'), /Quantitative|chapter/);
  assert.match(ask('1.4.1'), /for Quantitative Methods, chapter 1\.4 "Probability", module 1\.4\.1/);
});

test('subjects: all ten, in exam order, with short names, whether or not they are switched on', () => {
  const s = config.withDefaults(), subs = config.subjects(s);
  assert.deepEqual(subs.map(t => t.code), ['ETH', 'QM', 'ECO', 'FSA', 'CF', 'EQ', 'FI', 'DER', 'ALT', 'PM']);
  assert.equal(subs[4].name, 'Corporate Finance');
  assert.deepEqual([subs[1].chapters.length, subs[1].modules.length, subs[1].active, subs[6].modules.length, subs[6].active], [12, 41, true, 19, false]);
  assert.equal(subs.reduce((a, t) => a + t.modules.length, 0), config.modules(s.tree).length);
  // a chapter filed under a topic Settings doesn't know still shows; a subject whose chapters were removed stays listed
  s.tree = s.tree.filter(c => c.topic !== 'ALT').concat({ topic: 'XX', code: 'X1', name: 'Extra', modules: [{ code: 'X1.1', name: 'One' }] });
  const more = config.subjects(s);
  assert.equal(more.length, 11); assert.equal(more[10].modules[0].code, 'X1.1'); assert.deepEqual(more[8].modules, []);
});

test('exam sessions: every topic is in one half, and mock shares give each half 50%', () => {
  assert.deepEqual(config.EXAM_SESSIONS.flat().sort(), config.TOPICS.map(t => t.code).sort());
  const sh = config.mockShares(config.TOPICS);
  for (const codes of config.EXAM_SESSIONS) assert.ok(Math.abs(codes.reduce((a, c) => a + sh[c], 0) - 0.5) < 1e-9);
  assert.equal(sh.PM, 0.1);
  assert.equal(config.mockShares(config.TOPICS.map(t => Object.assign({}, t, { lo: 0, hi: 0 }))).ETH, 0.1, 'no weights: equal parts');
});

test('mocks: Quant keeps its own kinds, every other subject shares two, and each finished mock knows its subject', () => {
  assert.deepEqual([config.subjectMock('QM', false), config.subjectMock('QM', true), config.subjectMock('PM', false), config.subjectMock('PM', true)], ['quant', 'long', 'subject', 'subjectLong']);
  assert.equal(config.mockTopic('quant', { kind: 'quant' }), 'QM');           // attempts from before 1.6 carry no topic
  assert.equal(config.mockTopic('subjectLong', { topic: 'ECO' }), 'ECO');
  assert.equal(config.mockTopic('full', {}), null);
  assert.equal(config.mockTopic('drill', { topic: 'ECO' }), null);
  for (const k of ['quant', 'long', 'subject', 'subjectLong']) assert.equal(config.MOCKS[k].minutes * 60, config.MOCKS[k].n * config.PACE_SEC, k + ' runs at exam pace');
  assert.ok(config.isMock('full') && !config.isMock('retake') && !config.isMock('toString'));
});

test('exam weights: the 2027 ranges; stored settings with the old two are corrected once, edited ranges are kept', () => {
  const w = s => Object.fromEntries(s.topics.map(t => [t.code, `${t.lo}-${t.hi}`]));
  assert.deepEqual(w(config.withDefaults()), { ETH: '10-15', QM: '11-14', ECO: '6-9', FSA: '11-14', CF: '6-9', EQ: '11-14', FI: '11-14', DER: '6-9', ALT: '6-9', PM: '8-12' });
  const old = config.withDefaults(); delete old.weightsVersion;
  Object.assign(old.topics.find(t => t.code === 'DER'), { lo: 5, hi: 8, active: true }); Object.assign(old.topics.find(t => t.code === 'ALT'), { lo: 7, hi: 10 }); old.topics.find(t => t.code === 'ETH').lo = 12;
  const up = config.withDefaults(old);
  assert.deepEqual([w(up).DER, w(up).ALT, w(up).ETH], ['6-9', '6-9', '12-15']);
  assert.equal(up.topics.find(t => t.code === 'DER').active, true);
  const own = util.clone(old); Object.assign(own.topics.find(t => t.code === 'ALT'), { lo: 8, hi: 11 });
  assert.equal(w(config.withDefaults(own)).ALT, '8-11');
  // after the correction, choosing the old numbers on purpose sticks
  Object.assign(up.topics.find(t => t.code === 'DER'), { lo: 5, hi: 8 });
  assert.equal(w(config.withDefaults(up)).DER, '5-8');
});
