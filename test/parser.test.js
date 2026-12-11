const test = require('node:test');
const assert = require('node:assert/strict');
const { parseImport, extract } = require('../app/js/core/parser.js');
const config = require('../app/js/core/config.js');
const util = require('../app/js/core/util.js');

const tree = config.TREE;
const line = (o) => JSON.stringify(Object.assign({ topic: 'QM', module: '1.1.4', los: 'TWR vs MWR', diff: 'exam', q: 'Stem one?', A: 'a1', B: 'b1', C: 'c1', ans: 'B', why: 'because', wrong: { A: 'x', C: 'y' }, keys: '' }, o));

test('valid JSON Lines import with stable ids', () => {
  const text = [line({ q: 'What is the TWR?' }), line({ q: 'What is the MWR?', ans: 'c' })].join('\n');
  const r = parseImport(text, { tree });
  assert.equal(r.valid.length, 2);
  assert.equal(r.errors.length, 0);
  assert.equal(r.valid[1].ans, 'C');
  assert.equal(r.valid[0].id, util.stemId('What is the TWR?'));
  assert.equal(r.valid[0].id, util.stemId('  what is the   TWR? '), 'id is a hash of the normalised stem');
  assert.equal(r.valid[0].topic, 'QM');
});

test('code fences and stray text are stripped', () => {
  const text = 'Here are your questions:\n```json\n' + line({ q: 'Fenced one?' }) + '\n' + line({ q: 'Fenced two?' }) + '\n```\nHope this helps!';
  const r = parseImport(text, { tree });
  assert.equal(r.valid.length, 2);
  assert.equal(r.errors.length, 0);
  assert.equal(r.ignored, 2);
});

test('JSON array (pretty-printed) is accepted, with line numbers', () => {
  const arr = [JSON.parse(line({ q: 'Array one?' })), JSON.parse(line({ q: 'Array two?' }))];
  const text = JSON.stringify(arr, null, 2);
  const r = parseImport(text, { tree });
  assert.equal(r.valid.length, 2);
  assert.equal(r.valid[0]._line, 2);
  assert.ok(r.valid[1]._line > r.valid[0]._line);
});

test('a broken line is reported by line number and the rest still import', () => {
  const text = [line({ q: 'Good one?' }), '{"module":"1.1.4","q":"Broken","A":"a","B":', line({ q: 'Good two?' }), '{"module": "1.1.4", "q": "bad" "A": 1}'].join('\n');
  const r = parseImport(text, { tree });
  assert.equal(r.valid.length, 2);
  assert.deepEqual(r.errors.map(e => e.line), [2, 4]);
  assert.match(r.errors[0].reason, /not closed/);
  assert.match(r.errors[1].reason, /Not valid JSON/);
});

test('duplicates against the bank and within the paste', () => {
  const bank = [{ id: 'x1', q: 'Already Here?' }];
  const text = [line({ q: 'already here?' }), line({ q: 'New one?' }), line({ q: 'new  ONE?' })].join('\n');
  const r = parseImport(text, { tree, bank });
  assert.equal(r.valid.length, 1);
  assert.equal(r.duplicates.length, 2);
  assert.equal(r.duplicates[0].where, 'already in your bank');
  assert.equal(r.duplicates[1].where, 'same as line 2');
});

test('unknown module codes get the closest suggestion; remapping fixes them', () => {
  const text = [line({ q: 'U1?', module: '1.9.6' }), line({ q: 'U2?', module: '1.9.6' }), line({ q: 'U3?', module: '1.4.9' })].join('\n');
  const r = parseImport(text, { tree });
  assert.equal(r.valid.length, 0);
  const u = r.unknown.find(x => x.raw === '1.9.6');
  assert.deepEqual(u.lines, [1, 2]);
  assert.equal(u.suggestion.code, '1.9.5');
  assert.equal(r.unknown.find(x => x.raw === '1.4.9').suggestion.code, '1.4.3');
  const r2 = parseImport(text, { tree, remap: { '1.9.6': '1.9.5', '1.4.9': '1.4.3' } });
  assert.equal(r2.valid.length, 3);
  assert.equal(r2.valid[0].module, '1.9.5');
});

test('module names, answer formats and option prefixes are tolerated', () => {
  const text = [
    line({ q: 'Name tag?', module: 'Time-weighted and money-weighted returns', A: 'A) first', B: 'B. second', C: '(C) third', ans: 'b.' }),
    line({ q: 'Code plus name?', module: '1.6.2 Normal distribution, z-table', ans: 'Answer: C' }),
    JSON.stringify({ module: '1.0.2', question: 'Alias keys?', options: ['x', 'y', 'z'], answer: 'A', explanation: 'aliases' })
  ].join('\n');
  const r = parseImport(text, { tree });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  assert.equal(r.valid.length, 3);
  assert.equal(r.valid[0].module, '1.1.4');
  assert.deepEqual([r.valid[0].A, r.valid[0].B, r.valid[0].C], ['first', 'second', 'third']);
  assert.equal(r.valid[0].ans, 'B');
  assert.equal(r.valid[1].module, '1.6.2');
  assert.equal(r.valid[1].ans, 'C');
  assert.equal(r.valid[2].B, 'y');
});

test('default module fills lines without one; missing fields and D choices are errors', () => {
  const noMod = JSON.stringify({ q: 'No module?', A: '1', B: '2', C: '3', ans: 'A', why: 'w' });
  const r1 = parseImport(noMod, { tree });
  assert.equal(r1.errors.length, 1);
  assert.match(r1.errors[0].reason, /No module/);
  const r2 = parseImport(noMod, { tree, defaultModule: '1.3.1' });
  assert.equal(r2.valid[0].module, '1.3.1');
  assert.equal(r2.valid[0].diff, 'exam');
  const r3 = parseImport([JSON.stringify({ module: '1.0.2', q: 'Missing?', A: '1', C: '3', ans: 'A' }), JSON.stringify({ module: '1.0.2', q: 'Four?', A: '1', B: '2', C: '3', D: '4', ans: 'D', why: 'w' })].join('\n'), { tree });
  assert.match(r3.errors[0].reason, /Missing required fields: B, why/);
  assert.match(r3.errors[1].reason, /three choices/);
});

test('pretty-printed objects outside an array are joined across lines', () => {
  const obj = JSON.stringify(JSON.parse(line({ q: 'Pretty?' })), null, 2);
  const r = extract('Intro text\n' + obj + '\n' + line({ q: 'Next?' }));
  assert.equal(r.records.length, 2);
  assert.equal(r.records[0].line, 2);
  assert.equal(r.errors.length, 0);
});

test('a hostile stem is stored as text, not markup', () => {
  const r = parseImport(line({ q: '<img src=x onerror=alert(1)> What?' }), { tree });
  assert.equal(r.valid[0].q, '<img src=x onerror=alert(1)> What?');
  assert.equal(util.esc(r.valid[0].q), '&lt;img src=x onerror=alert(1)&gt; What?');
});
