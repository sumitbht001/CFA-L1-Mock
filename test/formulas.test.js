const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../app/js/core/formulaData.js');
const fx = require('../app/js/core/formulas.js');
const config = require('../app/js/core/config.js');
const util = require('../app/js/core/util.js');
const { parseImport, packText } = require('../app/js/core/parser.js');
const prompt = require('../app/js/core/prompt.js');

test('formula data: unique ids, Level I placement, valid references', () => {
  const ids = D.F.map(f => f.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(D.F.length >= 150, 'about 160 formulas');
  for (const f of D.F) {
    assert.ok(D.CAT[f.c], `${f.id}: category ${f.c}`);
    assert.ok(['L1', 'L2', 'P'].includes(f.l), `${f.id}: level`);
    if (f.l === 'L1') { assert.ok(D.MOD[f.id], `${f.id}: Level I formula without a module`); assert.ok(fx.TOPIC[f.tk], `${f.id}: topic ${f.tk}`); }
    for (const r of f.rel || []) assert.ok(fx.byId[r], `${f.id}: related ${r}`);
    assert.equal(fx.outs(f).length, fx.units(f).length, `${f.id}: outputs vs units`);
  }
  for (const id of Object.keys(D.MOD)) assert.ok(fx.byId[id], 'MOD ' + id);
  for (const id of Object.keys(D.DRILLOUT)) assert.ok(fx.byId[id], 'DRILLOUT ' + id);
});

test('the generated data file runs in strict mode and touches nothing outside itself', () => {
  const src = fs.readFileSync(path.join(__dirname, '../app/js/core/formulaData.js'), 'utf8');
  assert.match(src, /'use strict';/);
  const block = src.slice(src.indexOf("'use strict';"));
  assert.doesNotMatch(block, /\b(fetch|eval|Function|document|window|localStorage|XMLHttpRequest|require\(|process|globalThis|innerHTML|__proto__)\b/);
});

test('every formula computes finite results from its defaults', () => {
  let n = 0;
  for (const f of fx.F) { const r = fx.compute(f); assert.ok(fx.finite(r), `${f.id}: ${r}`); n += r.length; }
  assert.ok(n >= 250);
  assert.equal(fx.fmt(0.0525, '%'), '5.25%');
  assert.equal(fx.fmt(NaN, 'n'), '—');
});

test('known answers: PV of an annuity and Fisher', () => {
  const f = fx.byId['pv-annuity'], v = Object.fromEntries(f.v.map(x => [x[0], x[2]]));
  const r = fx.compute(f)[0], i = v.r / 100, n = v.n, pmt = v.pmt;
  if (i != null && n != null && pmt != null) assert.ok(Math.abs(Math.abs(r) - pmt * (1 - Math.pow(1 + i, -n)) / i) < 1e-6 * Math.abs(r) + 1e-9);
  // Saved values override defaults.
  const key = f.v[0][0], changed = fx.compute(f, { 'pv-annuity': { [key]: String(Number(f.v[0][2]) * 2) } })[0];
  assert.notEqual(changed, r);
});

test('Excel blocks: every placeholder resolves, in cell and named-range mode', () => {
  for (const f of fx.F) for (const mode of ['cell', 'name']) {
    const rows = fx.layout(f, 1, mode);
    const res = rows.filter(r => r.res != null);
    assert.equal(res.length, fx.outs(f).length);
    for (const r of res) {
      assert.doesNotMatch(r.b, /\{[#\w@]+\}/, `${f.id} ${mode}: ${r.b}`);
      assert.match(r.b, /^=/, `${f.id}: formula starts with =`);
      if (mode === 'cell') for (const m of r.b.matchAll(/\bB(\d+)\b/g)) assert.ok(Number(m[1]) >= 2 && Number(m[1]) <= rows[rows.length - 1].n, `${f.id}: ref B${m[1]}`);
    }
  }
  // Stacked blocks shift their references.
  const t = fx.benchTSV(['pv', 'fv']).split('\n\n');
  assert.equal(t.length, 2);
  const rows1 = fx.layout(fx.byId.pv, 1, 'cell');
  assert.ok(t[1].includes('B' + (rows1[rows1.length - 1].n + 3)), 'second block starts below the first');
});

test('BA II Plus steps run for every formula that has them', () => {
  let n = 0;
  for (const f of fx.F) {
    const s = fx.keySteps(f);
    if (!fx.hasBA(f.id)) { assert.equal(s, null); continue; }
    n++; assert.ok(Array.isArray(s) && s.length && s.every(x => typeof x === 'string'), f.id);
    assert.doesNotMatch(s.join(' '), /Check the inputs/, f.id);
  }
  assert.ok(n >= 90);
  assert.equal(fx.kbHTML('[CPT] <b> → 5'), '<kbd>CPT</kbd> &lt;b&gt; → <b>5</b>');
});

test('search: levels, categories, words and symbols', () => {
  const L1 = fx.filter({ lvl: 'L1' });
  assert.ok(L1.length > 100 && L1.every(f => f.l === 'L1'));
  assert.equal(L1[0].tk, 'qm', 'Level I starts with Quant, in curriculum order');
  assert.equal(fx.filter({ lvl: 'all' }).length, fx.F.length);
  assert.ok(fx.filter({ lvl: 'cfa' }).every(f => f.l !== 'P'));
  assert.ok(fx.filter({ lvl: 'all', cat: 'fi' }).every(f => f.c === 'fi'));
  assert.ok(fx.filter({ lvl: 'all', q: 'annuity' }).some(f => f.id === 'pv-annuity'));
  assert.ok(fx.filter({ lvl: 'all', q: '1-t' }).some(f => f.id === 'after-tax'));
  assert.equal(fx.filter({ lvl: 'all', q: 'zzzqqq' }).length, 0);
  assert.match(fx.grpLabel('t:qm'), /^Quantitative Methods · 11–14%$/);
  assert.equal(fx.grpLabel('t:dv', [{ code: 'DER', name: 'Derivatives', lo: 6, hi: 9 }]), 'Derivatives · 6–9%');
});

test('speed drill: sane questions, tolerance, givens', () => {
  const rand = util.rng(7), pool = fx.filter({ lvl: 'L1' });
  for (let i = 0; i < 200; i++) {
    const p = fx.drillPick(pool, rand);
    assert.ok(p && fx.finite(p.r), p && p.f.id);
    const t = fx.toDisp(p.r[p.o], fx.units(p.f)[p.o]);
    assert.ok(fx.check(p, String(t)).ok, `${p.f.id}: exact answer accepted`);
    assert.ok(fx.check(p, String(t * 1.003)).ok || Math.abs(t) < 1, `${p.f.id}: rounding allowed`);
    assert.equal(fx.check(p, String(t * 1.2 + 1)).ok, false, `${p.f.id}: wrong answer refused`);
    assert.equal(fx.check(p, '').ok, false);
    assert.ok(fx.givens(p).length >= 1);
  }
  const p = { f: fx.byId.ear, R: {}, r: [0.0525], o: 0 };
  assert.equal(fx.units(p.f)[0], '%');
  assert.ok(fx.check(p, '5.25%').ok && fx.check(p, '5.26').ok && !fx.check(p, '5.3').ok);
  assert.equal(fx.drillPick([], rand), null);
});

test('reconciler: routes agree, then point at the mismatch', () => {
  const ok = fx.reconcile({});
  assert.equal(ok.nBad, 0);
  assert.ok(Math.abs(ok.fcff - 700) < 1e-9, 'NI 750 + Dep 300 + Int 150 − FCInv 400 − WCInv 100');
  assert.ok(Math.abs(ok.fcfe - 700) < 1e-9, 'FCFF 700 − Int 150 + NB 150');
  const off = fx.reconcile({ cfo: '900' });
  assert.ok(off.nBad > 0 && off.why.some(w => /NI vs CFO/.test(w)));
  const fin = fx.reconcile({ fin: true });
  assert.equal(fin.onlyTxt, true, 'CFO excluding interest only breaks the textbook route');
});

test('links: every Quant link points at a real module and formula', () => {
  const mods = new Set(config.modules(config.TREE).map(m => m.code));
  for (const [m, ids] of Object.entries(fx.QM_LINKS)) {
    assert.ok(mods.has(m), 'module ' + m);
    for (const id of ids) assert.ok(fx.byId[id], `${m}: ${id}`);
  }
  assert.deepEqual(fx.linksFor({ module: '1.0.6' }), ['pv-annuity', 'fv-annuity', 'perpetuity', 'growing-perpetuity']);
  assert.deepEqual(fx.linksFor({ module: '1.0.6', formulas: ['wacc', 'nope'] }), ['wacc']);
  assert.ok(fx.modulesFor('pv-annuity').includes('1.0.6'));
  const qs = [{ id: 'a', module: '1.0.6' }, { id: 'b', module: '1.3.2' }, { id: 'c', module: '1.0.6', reported: true }, { id: 'd', module: '1.3.2', formulas: ['pv-annuity'] }];
  assert.deepEqual(fx.questionsFor('pv-annuity', qs), ['a', 'd']);
  assert.deepEqual(fx.cleanIds('PV, fv;<b>, fv'), ['pv', 'fv']);
});

test('fluency schedule: wrong resets, fast promotes, slow holds', () => {
  const today = '2026-12-16';
  let s = fx.applyDrill(null, { id: 'pv', ok: true, secs: 40, today });
  assert.equal(s.box, 1); assert.equal(s.due, '2026-12-17');
  s = fx.applyDrill(s, { id: 'pv', ok: true, secs: 50, today });
  assert.equal(s.box, 2); assert.equal(s.due, '2026-12-19');
  s = fx.applyDrill(s, { id: 'pv', ok: true, secs: 120, today });
  assert.equal(s.box, 2, 'slow but right keeps its box'); assert.equal(s.last, 'slow');
  s = fx.applyDrill(s, { id: 'pv', ok: false, timeout: true, secs: 90, today });
  assert.equal(s.box, 1); assert.equal(s.due, '2026-12-17'); assert.equal(s.last, 'timeout');
  const sum = fx.summary({ pv: s, ghost: { id: 'ghost', n: 9, ok: 9, secs: 9, due: today } }, '2026-12-17');
  assert.deepEqual([sum.practised, sum.n, sum.ok, sum.due], [1, 4, 3, 1]);
  assert.equal(sum.avgSec, Math.round(300 / 4));
});

test('questions carry formula ids through import and packs; prompts ask for them', () => {
  const line = o => JSON.stringify(Object.assign({ module: '1.0.6', q: 'Stem?', A: 'a', B: 'b', C: 'c', ans: 'A', why: 'w' }, o));
  const r = parseImport([line({ q: 'One?', formulas: ['pv-annuity', 'BAD ID!', 'pv-annuity'] }), line({ q: 'Two?', fx: 'pv, fv' }), line({ q: 'Three?' })].join('\n'), { tree: config.TREE });
  assert.deepEqual(r.valid.map(q => q.formulas), [['pv-annuity'], ['pv', 'fv'], undefined]);
  const pack = packText(r.valid);
  assert.match(pack, /"formulas":\["pv-annuity"\]/);
  assert.equal(pack.split('\n')[2].includes('formulas'), false);
  const again = parseImport(pack, { tree: config.TREE });
  assert.deepEqual(again.valid[1].formulas, ['pv', 'fv']);
  const p = prompt.askForMore({ tree: config.TREE, module: '1.0.6', count: 5, formulas: [{ id: 'pv-annuity', n: 'PV of an annuity' }] });
  assert.match(p, /pv-annuity \(PV of an annuity\)/);
  assert.match(p, /"formulas":\["pv-annuity"\]/);
  assert.doesNotMatch(prompt.askForMore({ tree: config.TREE, module: '1.0.6', count: 5 }), /formulas/);
});
