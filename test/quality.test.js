const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../app/js/core/quality.js');
const samples = require('../app/js/core/samples.js');

const calc = o => Object.assign({ id: 'c', module: '1.0.6', q: 'An investor receives $2,000 at the end of each year for 10 years. At 7%, the present value is closest to:', A: '$14,047', B: '$15,030', C: '$20,000', ans: 'A',
  why: 'PV = 2,000 × [1 − 1.07^−10] / 0.07 = 2,000 × 7.02358 = $14,047.16.', wrong: { B: '$15,030 treats it as an annuity due.', C: '$20,000 adds the payments without discounting.' } }, o);
const word = o => Object.assign({ id: 'w', module: 'ETH-1.1', q: 'Which statement about a soft dollar arrangement is most accurate?', A: 'It must benefit the client.', B: 'It must be refused.', C: 'It needs no disclosure.', ans: 'A',
  why: 'Brokerage belongs to the client, so whatever it buys has to help the client.', wrong: { B: 'Nothing forbids it.', C: 'It has to be disclosed.' } }, o);
const kinds = (q, mine) => Q.checkOne(q, mine).map(x => x.kind);

test('checks: good questions get no remark, the built-in samples included', () => {
  assert.deepEqual(Q.checkOne(calc()), []); assert.deepEqual(Q.checkOne(word()), []);
  for (const q of samples.list(0)) assert.deepEqual(Q.checkOne(q), [], q.q.slice(0, 60));
  assert.equal(Q.checkAll(samples.list(0), []).look, 0);
});

test('checks: a working that names another letter', () => {
  assert.match(Q.checkOne(word({ why: 'Brokerage belongs to the client. The correct answer is B because nothing else fits.' }))[0].text, /says the answer is B, but the key is A/);
  for (const end of ['so B is correct.', 'Therefore, B is correct.', 'The answer is B.', 'Correct: B.', 'Only B is correct.', '**B is correct.**', 'A and C are incorrect.', 'This makes choice B the best answer.']) assert.deepEqual(kinds(word({ why: 'Brokerage belongs to the client, ' + end })).concat(kinds(word({ why: 'Brokerage belongs to the client. ' + end }))).filter(k => k === 'key').length > 0, true, end);
  assert.deepEqual(kinds(word({ why: 'Option C is correct, since the client does not need to be told about any of it.' })), ['key']);
  assert.deepEqual(kinds(word({ why: 'A is incorrect because the arrangement may also help the firm in some cases.' })), ['key']);
  assert.deepEqual(kinds(word({ why: 'Answer: A. Brokerage belongs to the client. B is incorrect and C is incorrect.' })), []);
  // "least accurate": the keyed choice is the statement that is wrong
  const least = { q: 'Which statement about soft dollars is least accurate?', ans: 'B' }, all = { A: 'n', C: 'n' };
  assert.deepEqual(kinds(word(Object.assign({ why: 'B is incorrect: nothing forbids the arrangement. A and C are correct statements.', wrong: all }, least))), []);
  assert.deepEqual(kinds(word(Object.assign({ why: 'A is correct because it helps. B is correct as it stands. C is incorrect because disclosure is needed.', wrong: all }, least))), ['key']);
  // letters that are not choices
  assert.deepEqual(kinds(word({ q: 'Analyst A trades ahead of clients and Analyst B waits. Who most likely violates the Standards?', A: 'Analyst A', B: 'Analyst B', C: 'Both', why: 'Trading ahead of clients is a violation. B is right to wait for clients to act first.' })), []);
  assert.deepEqual(kinds(word({ ans: 'C', why: 'Key: A rise in yields lowers the price, and the longest bond moves the most.', wrong: { A: 'n', B: 'n' } })), []);
  assert.deepEqual(kinds(word({ why: 'The best answer is a client-first one: a soft dollar arrangement has to help the client.' })), []);
  assert.deepEqual(kinds(word({ why: 'Under Standard III(A) the brokerage belongs to the client. Plan B is not an option for them.' })), []);
});

test('checks: a working that ends at another choice, or at none', () => {
  const r = Q.checkOne(calc({ ans: 'B', wrong: {} }));
  assert.equal(r.length, 1); assert.match(r[0].text, /gives the number in A \(\$14,047\) and never the one in B/); assert.equal(r[0].kind, 'key');
  assert.deepEqual(Q.checkOne(calc({ why: 'PV = 2,000 × 6.5 = $13,000.00, using the table of annuity factors.' })).map(x => x.kind), ['gap']);
  // percent against decimal, rounding, and number words
  assert.deepEqual(kinds(calc({ q: 'The mean is closest to:', A: '7.49%', B: '8.07%', C: '8.33%', why: '(1.20 × 0.90 × 1.15)^(1/3) − 1 is about 0.0749 a year.', wrong: {} })), []);
  assert.deepEqual(kinds(calc({ q: 'The number of independent bets is closest to:', A: '0', B: '1', C: '2', why: 'Because both rows are the same, there are zero independent bets here.', wrong: {} })), []);
  // a choice that repeats a number given in the question proves nothing
  assert.deepEqual(kinds(calc({ q: 'The price in millions is closest to:', A: '$9.64 million', B: '$9.82 million', C: '$9.99 million', ans: 'B', why: 'Price = 10,000,000 × 0.982 = $9,820,000.', wrong: {} })), []);
  assert.deepEqual(kinds(calc({ q: 'The expected loss is closest to:', A: '80 bps', B: '120 bps', C: '200 bps', ans: 'B', why: '0.02 × 0.60 = 0.012', wrong: {} })), []);
  assert.deepEqual(kinds(calc({ q: 'The preferred share is worth closest to:', A: '$27', B: '$30', C: '$33', ans: 'B', why: 'V = 3.00/0.10 = $30.', wrong: { A: '$30.00 less one dividend, as if it were paid today.', C: '$30.00 plus one dividend.' } })), []);
  assert.match(Q.checkOne(calc({ q: 'The stated rate is 8.00%, compounded quarterly. The effective rate is closest to:', A: '8.00%', B: '8.24%', C: '8.30%', why: 'EAR = (1 + 0.08/4)^4 − 1 = 1.0824 − 1 = 8.24%', wrong: {} }))[0].text, /ends at the number in B \(8.24%\), not at the one in A/);
  assert.match(Q.checkOne(calc({ q: 'The price change is closest to:', A: '−6.2%', B: '6.2%', C: '3.1%', ans: 'B', why: 'Change = −6.2 × 1% = −6.2%', wrong: {} }))[0].text, /negative number, as in A/);
  assert.deepEqual(kinds(calc({ q: 'With a yield of 8.00% and a price change of 1.2, the result is closest to:', A: '9.50%', B: '8.00%', C: '7.00%', why: 'Start from the 8.00% yield and add the spread and the adjustment.', wrong: {} })), []);
});

test('checks: mixed-up letters, equal choices, one-sided notes', () => {
  assert.match(Q.checkOne(calc({ wrong: { B: '$20,000 adds the payments without discounting.', C: '$15,030 treats it as an annuity due.' } }))[0].text, /notes on B and C look swapped/);
  assert.match(Q.checkOne(word({ C: 'it must be  refused.' }))[0].text, /B and C are the same choice/);
  assert.deepEqual(kinds(calc({ A: '−5%', B: '5%', C: '6%', ans: 'A', q: 'The return is closest to:', why: 'The price falls from 100 to 95, which is −5% over the year.', wrong: {} })), [], 'a sign makes a different choice');
  assert.deepEqual(kinds(word({ wrong: { B: 'Nothing forbids it.' } })), ['gap']);
  const pack = Array.from({ length: 24 }, (_, i) => word({ id: 'p' + i, q: 'Question ' + i + ' on soft dollars is most accurate about' })), r = Q.checkAll(pack.concat(word({ id: 'one', wrong: { B: 'Nothing forbids it.' } })), []);
  assert.match(r.byId.get('one')[0].text, /not C.*C may be the right one/); assert.equal(r.counts.key, 1, 'in a bank that explains both, a single note points at the key');
});

test('checks: gaps and style', () => {
  assert.deepEqual(kinds(word({ why: 'By definition.' })), ['gap']);
  assert.deepEqual(kinds(word({ q: 'Based on Exhibit 2, which arrangement is most likely allowed?' })), ['gap']);
  assert.deepEqual(kinds(word({ q: 'On a price chart, a stock that closes below its 200-day average is most likely seen as' })), []);
  assert.deepEqual(kinds(word({ q: 'An inflation figure 2% above expectations is most likely to lead a central bank to' })), []);
  assert.deepEqual(kinds(word({ q: 'Using the table below, which arrangement is most likely allowed?' })), ['gap']);
  assert.deepEqual(kinds(word({ q: 'All of these are allowed EXCEPT:' })), ['style']);
  assert.deepEqual(kinds(word({ C: 'None of the above' })), ['style']);
  assert.deepEqual(kinds(word({ A: 'It must benefit the client whose brokerage pays for it, whatever the firm would like.' })), ['style']);
});

test('checks: twice sure of the same other answer', () => {
  assert.deepEqual(kinds(word(), { B: 2 }), ['you']); assert.deepEqual(kinds(word(), { B: 1, C: 1 }), []);
  const item = (ans, conf) => ({ qid: 'w', ans, conf, q: word() });
  assert.deepEqual(Q.sureMisses([{ items: [item('B', 'sure'), item('A', 'sure')] }, { items: [item('B', 'sure'), item('C', 'guess')] }]).get('w'), { B: 2 });
});

test('checks: near twins are found, the same question with other numbers is not', () => {
  const a = word({ id: 'a' }), b = word({ id: 'b', q: 'Which statement about a soft dollar arrangement is the most accurate?' });
  const r = Q.checkAll([a, b, calc({ id: 'c1' }), calc({ id: 'c2', q: 'An investor receives $3,500 at the end of each year for 12 years. At 6%, the present value is closest to:', A: '$29,343', B: '$31,104', C: '$42,000', why: '3,500 × 8.38384 = $29,343.45 today.', wrong: {} })], []);
  assert.deepEqual([...r.byId.keys()].sort(), ['a', 'b']); assert.equal(r.counts.twin, 2);
  const long = n => word({ id: 'l' + n, q: `An analyst gathers the following about a portfolio: the expected return is 12%, the standard deviation is ${n}%, the risk-free rate is 3% and the market premium is 6%. The Sharpe ratio of the portfolio is most accurately described as` });
  assert.equal(Q.checkAll([long(20), long(25)], []).counts.twin, 0);
  assert.match(Q.checkNew([b], [a]).get(b)[0].text, /^Nearly the same as/, 'found before saving as well');
});

test('checks: "checked" holds until the text or the key changes; reported questions are left out', () => {
  const q = word({ why: 'By definition.' }); assert.equal(Q.checkAll([q], []).look, 1);
  q.checked = Q.stamp(q); let r = Q.checkAll([q], []); assert.equal(r.look, 0); assert.equal(r.checked, 1);
  q.flagged = true; q.note = 'mine'; assert.ok(Q.isChecked(q), 'notes and flags do not matter');
  q.ans = 'B'; r = Q.checkAll([q], []); assert.equal(r.look, 1); assert.equal(r.checked, 0);
  assert.equal(Q.checkAll([Object.assign({}, q, { reported: true })], []).look, 0);
});

test('checks: lopsided keys and long right answers are mentioned for the bank as a whole', () => {
  const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const r = Q.checkAll(many(60, i => word({ id: 'q' + i, q: `Question ${i} about topic ${i * 7}: which is most accurate?`, ans: i % 2 ? 'B' : 'ABC'[i % 3], A: 'Short', B: 'A somewhat longer one', C: 'Tiny' })), []);
  assert.equal(r.notes.length, 2); assert.match(r.notes[0], /^B is right in \d+%/); assert.match(r.notes[1], /longest/);
  assert.deepEqual(Q.checkAll(many(20, i => word({ id: 'q' + i })), []).notes, [], 'too few to say anything');
});

test('checks: odd or missing fields do no harm', () => {
  for (const q of [{ id: 'x', q: '', A: '', B: '', C: '', ans: 'A', why: '' }, { id: 'y', ans: 'C' }, { id: 'z', q: null, A: 1, B: 2, C: 3, ans: 'B', why: 5, wrong: null }]) assert.ok(Array.isArray(Q.checkOne(q)));
  assert.equal(Q.checkAll(null, null).n, 0);
});
