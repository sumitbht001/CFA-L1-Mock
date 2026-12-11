// Builds the import text for the click-through: 20 valid questions, 1 broken line, 1 duplicate of a sample, 1 unknown module.
const r2 = x => Math.round(x * 100) / 100, money = x => '$' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lines = [];
const put = (o, ansIdx, vals) => { const L = ['A', 'B', 'C']; const opts = {}; vals.forEach((v, i) => { opts[L[i]] = v; }); lines.push(JSON.stringify(Object.assign({ topic: 'QM', diff: 'exam' }, o, opts, { ans: L[ansIdx] }))); };
[[1000, 5, 3], [2500, 4, 6], [800, 6, 10], [5000, 3, 4]].forEach(([pv, r, n], k) => {
  const fv = pv * (1 + r / 100) ** n, simple = pv * (1 + r / 100 * n), wrong2 = pv * (1 + r / 100) ** (n - 1);
  const v = [money(r2(fv)), money(r2(simple)), money(r2(wrong2))], order = [[0, 1, 2], [1, 0, 2], [2, 1, 0], [1, 2, 0]][k];
  put({ module: '1.0.2', los: 'future value of a single sum', q: `An investor deposits ${money(pv)} at ${r}% compounded annually for ${n} years. The future value is closest to:`, why: `FV = ${pv} × (1.0${r})^${n} = ${money(r2(fv))}.`, wrong: {}, keys: `N=${n} → I/Y=${r} → PV=-${pv} → PMT=0 → CPT FV` }, order.indexOf(0), order.map(i => v[i]));
});
[[50, 56, 2], [80, 74, 3], [25, 30, 1], [120, 126, 4]].forEach(([p0, p1, d], k) => {
  const hpr = (p1 - p0 + d) / p0 * 100, noD = (p1 - p0) / p0 * 100, onEnd = (p1 - p0 + d) / p1 * 100;
  const v = [hpr.toFixed(2) + '%', noD.toFixed(2) + '%', onEnd.toFixed(2) + '%'], order = [[1, 0, 2], [0, 2, 1], [2, 0, 1], [0, 1, 2]][k];
  put({ module: '1.1.1', los: 'holding period return', q: `A share bought at $${p0} is sold one year later at $${p1} after paying a $${d} dividend. The holding period return is closest to:`, why: `HPR = (${p1} − ${p0} + ${d}) / ${p0} = ${hpr.toFixed(2)}%.` }, order.indexOf(0), order.map(i => v[i]));
});
[[3, 7, 8, 2], [10, 12, 5, 9], [4, 4, 10, 6], [1, 9, 5, 5]].forEach((xs, k) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length, s = [...xs].sort((a, b) => a - b), med = (s[1] + s[2]) / 2, wrongMean = xs.reduce((a, b) => a + b, 0) / (xs.length - 1);
  const v = [m.toFixed(2) + '%', med.toFixed(2) + '%', wrongMean.toFixed(2) + '%'];
  if (new Set(v).size < 3) v[1] = (med + 0.5).toFixed(2) + '%';
  put({ module: '1.3.2', los: 'arithmetic mean', q: `Quarterly returns were ${xs.join('%, ')}% (set ${k + 1}). The arithmetic mean quarterly return is closest to:`, why: `Mean = (${xs.join(' + ')}) / ${xs.length} = ${m.toFixed(2)}%.` }, 0, v);
});
[[0.4, 0.5], [0.3, 0.6], [0.7, 0.2], [0.25, 0.8]].forEach(([a, b], k) => {
  const both = a * b, either = a + b - a * b, sum = a + b;
  const v = [(both * 100).toFixed(0) + '%', (either * 100).toFixed(0) + '%', (Math.min(sum, 1) * 100).toFixed(0) + '%'], order = [[2, 0, 1], [0, 1, 2], [1, 2, 0], [0, 2, 1]][k];
  put({ module: '1.4.2', los: 'joint probability of independent events', q: `Events X and Y are independent with P(X) = ${a} and P(Y) = ${b}. The probability that both occur is closest to:`, why: `P(X and Y) = ${a} × ${b} = ${(both * 100).toFixed(0)}%.` }, order.indexOf(0), order.map(i => v[i]));
});
[[12, 36], [20, 100], [9, 81], [15, 25]].forEach(([sd, n], k) => {
  const se = sd / Math.sqrt(n), v = [se.toFixed(2) + '%', (sd / n).toFixed(2) + '%', (sd / Math.sqrt(n - 1)).toFixed(2) + '%'], order = [[1, 2, 0], [0, 1, 2], [2, 0, 1], [1, 0, 2]][k];
  put({ module: '1.8.1', los: 'standard error of the sample mean', q: `A sample of ${n} returns has a standard deviation of ${sd}%. The standard error of the sample mean is closest to:`, why: `SE = ${sd} / √${n} = ${se.toFixed(2)}%.` }, order.indexOf(0), order.map(i => v[i]));
});
const text = [
  'Here are your questions:',
  '```jsonl',
  ...lines.slice(0, 10),
  '{"module":"1.0.2","q":"This line is broken because the object never closes","A":"1","B":"2","C":"3","ans":"A","why":"x"',
  ...lines.slice(10),
  '{"module":"1.1.1","q":"A fund returned 20%, −10% and 15% in three consecutive years. Its geometric mean annual return is closest to:","A":"7.49%","B":"8.33%","C":"6.98%","ans":"A","why":"dup"}',
  '{"module":"1.4.9","q":"A test question tagged to a module that does not exist: the probability of rolling a six on a fair die is closest to:","A":"16.67%","B":"20.00%","C":"33.33%","ans":"A","why":"1/6 = 16.67%."}',
  '```'
].join('\n');
module.exports = { text, validCount: lines.length };
if (require.main === module) console.log(text);
