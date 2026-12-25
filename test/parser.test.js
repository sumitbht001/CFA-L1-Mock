const test = require('node:test');
const assert = require('node:assert/strict');
const { parseImport, extract } = require('../app/js/core/parser.js');
const config = require('../app/js/core/config.js');
const util = require('../app/js/core/util.js');

const tree = config.TREE, quantOnly = tree.filter(c => c.topic === 'QM');   // quantOnly: a tree whose other chapters were removed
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

test('modules a file asks for can be created: codes make their chapter, names come along, the topic switches on', () => {
  const text = ['PM-1.2', 'PM-1.1', 'PM-1.10', 'PM-1.2'].map((m, i) => line({ q: `P${i}?`, topic: 'PM', module: m })).join('\n');
  const tree = quantOnly, r = parseImport(text, { tree });
  assert.equal(r.valid.length, 0);
  assert.deepEqual(r.unknown.map(u => [u.raw, u.topic, u.lines.length]), [['PM-1.2', 'PM', 2], ['PM-1.1', 'PM', 1], ['PM-1.10', 'PM', 1]]);
  assert.ok(r.unknown.every(u => config.looksNew(u.raw, u.suggestion)), 'PM modules are never pre-filed under Quant');
  const before = JSON.stringify([tree, config.TOPICS]);
  const plan = config.planModules(tree, config.TOPICS, r.unknown);
  assert.equal(JSON.stringify([tree, config.TOPICS]), before, 'inputs untouched');
  const ch = plan.tree.find(c => c.code === 'PM-1');
  assert.equal(ch.topic, 'PM'); assert.equal(ch.name, 'Portfolio Management');
  assert.deepEqual(ch.modules.map(m => m.code), ['PM-1.1', 'PM-1.2', 'PM-1.10']);
  assert.equal(ch.modules[1].name, 'Portfolio Risk and Return: Part II');
  assert.equal(ch.modules[2].name, 'PM-1.10');
  assert.deepEqual(plan.activated, ['PM']);
  assert.ok(plan.topics.find(t => t.code === 'PM').active);
  const r2 = parseImport(text, { tree: plan.tree, remap: plan.remap });
  assert.equal(r2.valid.length, 4); assert.ok(r2.valid.every(q => q.topic === 'PM'));
});

test('modules given by title get the next free code in their topic; an unclear topic is marked as a guess', () => {
  const text = [line({ q: 'F1?', topic: 'Financial Statement Analysis', module: 'Analyzing Balance Sheets' }), line({ q: 'F2?', topic: 'fsa', module: 'Analyzing Income Statements' }), line({ q: 'F3?', topic: '', module: 'Mystery Reading' })].join('\n');
  const tree = quantOnly, r = parseImport(text, { tree });
  const plan = config.planModules(tree, config.TOPICS, r.unknown);
  assert.deepEqual(plan.added.map(a => [a.code, a.name, a.guessed]), [['FSA-1.1', 'Analyzing Balance Sheets', false], ['FSA-1.2', 'Analyzing Income Statements', false], ['QM-1.1', 'Mystery Reading', true]]);
  const r2 = parseImport(text, { tree: plan.tree, remap: plan.remap });
  assert.deepEqual(r2.valid.map(q => [q.topic, q.module]), [['FSA', 'FSA-1.1'], ['FSA', 'FSA-1.2'], ['QM', 'QM-1.1']]);
  const named = config.planModules(plan.tree, plan.topics, [{ raw: 'Inventories', topic: 'FSA', name: ' Analysis of Inventories ' }]);
  assert.deepEqual(named.added.map(a => [a.code, a.name]), [['FSA-1.3', 'Analysis of Inventories']]);
  assert.deepEqual(named.activated, []);
});

test('slips still point to the module they look like', () => {
  const at = m => parseImport(line({ q: 'S?', module: m }), { tree }).unknown[0];
  for (const m of ['1.4.9', 'Time-wieghted and mony-weighted returnes']) { const u = at(m); assert.ok(u && !config.looksNew(u.raw, u.suggestion), m); }
  const u = at('Market Organization and Structure'); assert.ok(config.looksNew(u.raw, u.suggestion), 'a 2026 module that 2027 dropped is offered as new');
});

test('every topic is ready for imports: codes, titles, titles after a code and topic names all find their module', () => {
  const rows = [
    ['ECO', 'ECO-1.4', 'ECO-1.4'], ['Economics', 'Monetary Policy', 'ECO-1.4'], ['FSA', 'FSA-1.3 Balance sheets', 'FSA-1.3'], ['Financial Reporting and Analysis', 'Inventories', 'FSA-1.6'],
    ['Corporate Issuers', 'Capital Structure', 'CF-1.6'], ['Equities', 'Discounted Cash Flow and Growth Models', 'EQ-1.6'], ['FI', 'fi-1.19', 'FI-1.19'], ['Fixed Income', 'Credit Risk', 'FI-1.14'],
    ['Derivatives and Risk Management', 'Option Replication Using Put-Call Parity', 'DER-1.9'], ['ALT', 'Hedge Funds', 'ALT-1.6'], ['Portfolio Construction', 'PM-1.1', 'PM-1.1'],
    ['Ethics', 'Standard III: Duties to Clients', 'ETH-1.5'], ['ETH', 'ETH-1.10', 'ETH-1.10']
  ];
  const r = parseImport(rows.map(([topic, module], i) => line({ q: `T${i}?`, topic, module })).join('\n'), { tree });
  assert.deepEqual(r.unknown.map(u => u.raw + ' > ' + JSON.stringify(u.suggestion)), []);
  assert.deepEqual(r.valid.map(q => q.module), rows.map(x => x[2]));
  assert.ok(r.valid.every(q => q.module.startsWith(q.topic + '-')));
});

test('a topic that was fully studied stays fully studied when it gains a module', () => {
  const plan = config.planModules(tree, config.TOPICS, [{ raw: 'QM-1.1' }]);
  assert.deepEqual(config.keepStudied({ QM: '1.9C.2' }, tree, plan.tree), { QM: 'QM-1.1' });
  assert.deepEqual(config.keepStudied({ QM: '1.4.1', PM: '' }, tree, plan.tree), { QM: '1.4.1', PM: '' });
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

test('a note on why the keyed choice is wrong is kept apart, never shown, and stays out of shared packs', () => {
  const line = o => JSON.stringify(Object.assign({ module: '1.0.6', q: 'Which covenant is negative?', A: 'Paying taxes', B: 'A debt limit', C: 'Keeping insurance', ans: 'C', why: 'Negative covenants restrict the issuer.' }, o));
  const one = o => parseImport(line(o), { tree }).valid[0], q = one({ wrong: { A: 'Affirmative.', C: 'Affirmative as well.' } });
  assert.deepEqual(q.wrong, { A: 'Affirmative.' }); assert.equal(q.denied, 'Affirmative as well.');
  assert.ok(!require('../app/js/core/parser.js').packText([q]).includes('denied'));
  for (const C of ['Correct answer.', 'n/a', '-', 'This is the correct choice.', '']) assert.ok(!('denied' in one({ wrong: { A: 'x', B: 'y', C } })), C);
});
