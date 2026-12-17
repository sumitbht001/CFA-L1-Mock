/* The formula engine: calculator, Excel blocks, BA II Plus steps, search, speed drill, FCFF/FCFE reconciler,
   links between questions and formulas, and a spaced-repetition schedule for formula fluency.
   Pure logic, no page access, so it runs in the app (window.CFA.formulas) and in tests. The formulas come from
   formulaData.js (generated from the Finance Formula Bench); the logic is ported from the bench's own page. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'formulas', ['util', 'config', 'formulaData'], function (util, config, D) {
  'use strict';
  const { CAT, F, TOP, BA, DRILLOUT, DRILLFIX } = D;
  const esc = util.esc;
  const byId = Object.fromEntries(F.map(f => [f.id, f]));
  const ORD = Object.fromEntries(F.map((f, i) => [f.id, i]));
  const TOPORD = Object.keys(TOP);
  /** Bench topic keys -> this app's topic codes (config.TOPICS). */
  const TOPIC = { qm: 'QM', ec: 'ECO', cf: 'CF', fsa: 'FSA', eq: 'EQ', fi: 'FI', dv: 'DER', al: 'ALT', pc: 'PM' };
  const LEVELS = [['L1', 'Level I'], ['cfa', 'CFA only'], ['all', 'All'], ['L2', 'Level II'], ['P', 'Practitioner']];

  // ---------------------------------------------------------------- calculator
  const items = s => String(s).split(/[,;\s]+/).filter(Boolean);
  /** The text in an input box: R (a drill's inputs) first, then the saved values, then the default. */
  function raw(f, vr, vals, R) {
    if (R) return R[vr[0]] != null ? R[vr[0]] : String(vr[2]);
    const v = vals && vals[f.id];
    return v && v[vr[0]] != null ? v[vr[0]] : String(vr[2]);
  }
  function values(f, vals, R) {
    const o = {};
    f.v.forEach(vr => {
      const r = raw(f, vr, vals, R), k = vr[3];
      o[vr[0]] = k === '%' ? Number(r) / 100 : k === 'L' ? items(r).map(Number) : k === 'P' ? items(r).map(x => Number(x) / 100) : Number(r);
    });
    return o;
  }
  const outs = f => Array.isArray(f.x) ? f.x : [[f.o || 'Result', f.x]];
  const units = f => Array.isArray(f.u) ? f.u : [f.u];
  function compute(f, vals, R) {
    try { const r = f.r(values(f, vals, R)); return Array.isArray(r) ? r : [r]; } catch (e) { return outs(f).map(() => NaN); }
  }
  const finite = r => r.every(x => typeof x === 'number' && isFinite(x));
  const nf = (x, d) => x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
  function fmt(x, u) {
    if (typeof x !== 'number' || !isFinite(x)) return '—';
    switch (u) {
      case '%': return nf(x * 100, 2) + '%';
      case 'x': return nf(x, 2) + '×';
      case 'd': return nf(x, 1) + ' days';
      case 'y': return nf(x, 2) + ' yrs';
      case 'bp': return nf(x * 10000, 0) + ' bp';
      case 'n4': return nf(x, 4);
      default: return nf(x, Math.abs(x) >= 100 ? 2 : 4);
    }
  }

  // ---------------------------------------------------------------- Excel
  /** Rows for an Excel block starting at row `start`: labels in A, inputs and formulas in B. mode 'cell' | 'name'. */
  function layout(f, start, mode, vals, R, pfx) {
    pfx = pfx || 'in_';
    const rows = []; let row = start; rows.push({ n: row++, a: f.n, b: '', t: 1 });
    const refs = {};
    f.v.forEach(vr => {
      const [k, lab, , kind, sh] = vr, r = raw(f, vr, vals, R), nm = pfx + k;
      if (kind === 'L' || kind === 'P') {
        const it = items(r), a = row, base = sh === 'CF' ? 0 : 1;
        it.forEach((x, i) => rows.push({ n: row++, a: `${sh}${i + base}`, b: kind === 'P' ? x + '%' : x, nm: i === 0 ? nm : '', pct: kind === 'P' }));
        refs[k] = { all: `B${a}:B${row - 1}`, first: `B${a}`, rest: `B${a + 1}:B${row - 1}`, name: nm, a, z: row - 1 };
      } else {
        rows.push({ n: row, a: lab, b: kind === '%' ? r + '%' : r, nm, pct: kind === '%' });
        refs[k] = { all: `B${row}`, first: `B${row}`, rest: `B${row}`, name: nm, a: row, z: row }; row++;
      }
    });
    const o = outs(f), cells = o.map((_, i) => `B${row + i}`);
    const sub = t => t.replace(/\{#(\d+)\}/g, (m, i) => cells[i]).replace(/\{(\w+)(@0|@rest)?\}/g, (m, k, s) => {
      const r = refs[k]; if (!r) return m;
      if (mode === 'name') return s === '@0' ? `INDEX(${r.name},1)` : s === '@rest' ? `OFFSET(INDEX(${r.name},2),0,0,ROWS(${r.name})-1)` : r.name;
      return s === '@0' ? r.first : s === '@rest' ? r.rest : r.all;
    });
    o.forEach(([lab, t], i) => rows.push({ n: row++, a: lab, b: sub(t), res: i }));
    rows.refs = refs;
    return rows;
  }
  const tsv = rows => rows.map(r => r.t ? r.a : `${r.a}\t${r.b}`).join('\n');
  /** Several blocks stacked on one sheet, one blank row apart, every reference shifted to its own rows. */
  function benchTSV(ids, vals) {
    let start = 1; const parts = [];
    ids.filter(id => byId[id]).forEach(id => { const rows = layout(byId[id], start, 'cell', vals); parts.push(tsv(rows)); start = rows[rows.length - 1].n + 2; });
    return parts.join('\n\n');
  }
  const resultFormulas = (f, mode, vals) => layout(f, 1, mode, vals).filter(x => x.res != null).map(x => x.b);

  // ---------------------------------------------------------------- BA II Plus
  /** Ordered keystrokes as plain text with [KEY] tokens, or null if the formula needs none. */
  function keySteps(f, vals, R) {
    if (!BA[f.id]) return null;
    try { return BA[f.id](values(f, vals, R), compute(f, vals, R)); } catch (e) { return ['Check the inputs: the keystrokes need valid numbers.']; }
  }
  /** One step as HTML: escaped text, [KEY] tokens as <kbd>, the result after the arrow in bold. */
  const kbHTML = x => esc(x).replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>').replace(/→ ([^<(]+?)(\s+\(|$)/, '→ <b>$1</b>$2');
  const SETUP = [
    'Set P/Y to 1. The factory default is 12, which silently turns every rate into a monthly one: [2ND] [I/Y] 1 [ENTER] [2ND] [CPT].',
    'Show more decimals: [2ND] [.] 9 [ENTER] [2ND] [CPT] (floating display).',
    'Chain vs AOS: out of the box the calculator works strictly left to right (Chain), so 2 + 3 × 4 = 20. To switch to normal precedence (AOS): [2ND] [.] then [↓] four times to Chn, [2ND] [ENTER], [2ND] [CPT].',
    'Clear before every question: the TVM keys with [2ND] [FV]; a worksheet with [2ND] [CE|C] while you are inside it.',
    'PV and FV must have opposite signs. If they don\'t, [CPT] [I/Y] gives Error 5.',
    'BGN on the screen means annuity-due mode is on. Switch back to END after the question: [2ND] [PMT] [2ND] [ENTER].',
    '[2ND] [+|-] (RESET) [ENTER] wipes everything, including P/Y (back to 12) and Chain mode.'
  ];

  // ---------------------------------------------------------------- search and groups
  const topicOf = (tk, topics) => (topics || config.TOPICS).find(t => t.code === TOPIC[tk]);
  const grpKey = (f, lvl) => (lvl === 'L1' || lvl === 'cfa') ? (f.l === 'L1' ? 't:' + f.tk : 't:zz') : 'c:' + f.c;
  /** Group heading. Level I groups use this app's topic names and exam weights, so they match Settings. */
  function grpLabel(k, topics) {
    if (k === 't:zz') return 'Level II: beyond your exam';
    if (k.startsWith('t:')) { const t = topicOf(k.slice(2), topics); return t ? `${t.name} · ${t.lo}–${t.hi}%` : TOP[k.slice(2)].join(' · '); }
    return CAT[k.slice(2)];
  }
  const grpRank = k => k.startsWith('t:') ? (k === 't:zz' ? 99 : TOPORD.indexOf(k.slice(2))) : Object.keys(CAT).indexOf(k.slice(2));
  const norm = s => s.toLowerCase().replace(/[−–—]/g, '-');
  /** Formulas matching {q, cat, lvl}, in topic (Level I) or category order. Symbols in the query match formula text. */
  function filter(o) {
    o = o || {};
    const lvl = o.lvl || 'L1', cat = o.cat || 'all';
    const qs = norm(String(o.q || '').trim()), q = qs.split(/\s+/).filter(Boolean), qc = qs.replace(/\s+/g, ''), sym = /[^a-z&\s]/.test(qs);
    const words = q.filter(w => /[a-z]{2,}/.test(w)), other = q.filter(w => !/[a-z]{2,}/.test(w)).join('');
    return F.filter(f => {
      if (cat !== 'all' && f.c !== cat) return false;
      if (lvl === 'cfa' && f.l === 'P') return false;
      if (['L1', 'L2', 'P'].includes(lvl) && f.l !== lvl) return false;
      if (!q.length) return true;
      const h = norm(f.n + ' ' + f.a + ' ' + f.f + ' ' + f.t + ' ' + (f.mod || '') + ' ' + CAT[f.c] + ' ' + f.id);
      if (sym) { const hc = h.replace(/\s+/g, ''); return hc.includes(qc) || (words.length > 0 && words.every(w => h.includes(w)) && hc.includes(other)); }
      return q.every(w => new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(h));
    }).sort((x, y) => grpRank(grpKey(x, lvl)) - grpRank(grpKey(y, lvl)) || ORD[x.id] - ORD[y.id]);
  }

  // ---------------------------------------------------------------- speed drill
  const decs = x => { const t = String(x); return t.includes('.') ? t.split('.')[1].length : 0; };
  function jit(x, isInt, rand) {
    if (x === 0) return 0;
    let y = x * (0.7 + rand() * 0.6);
    if (isInt) { y = Math.round(y); return y === 0 ? Math.sign(x) : y; }
    return +y.toFixed(Math.min(4, Math.max(decs(x), Math.abs(x) < 1 ? 2 : 0)));
  }
  /** Fresh inputs within ±30% of the defaults; counts such as periods and days stay as they are. */
  function drillRaw(f, rand) {
    const R = {};
    f.v.forEach(([k, , d, kind]) => {
      if (DRILLFIX.includes(k)) { R[k] = String(d); return; }
      if (kind === 'L' || kind === 'P') { R[k] = items(d).map(Number).map(x => jit(x, Number.isInteger(x) && Math.abs(x) >= 2, rand)).join(', '); return; }
      const n = Number(d); R[k] = String(kind === '%' ? jit(n, false, rand) : jit(n, Number.isInteger(n) && Math.abs(n) >= 2, rand));
    });
    return R;
  }
  /** A question from the pool: {f, R, r, o}. The answer must stay sane (same sign, within 20× of the default's). */
  function drillPick(pool, rand) {
    rand = rand || Math.random;
    if (!pool.length) return null;
    for (let a = 0; a < 60; a++) {
      const f = pool[Math.floor(rand() * pool.length)], o = DRILLOUT[f.id] || 0, d = compute(f, null, {})[o];
      const R = drillRaw(f, rand), r = compute(f, null, R), t = r[o];
      if (r.every(x => isFinite(x)) && isFinite(d) && Math.sign(t) === Math.sign(d) && Math.abs(t) <= 20 * Math.abs(d) + 1e-9 && Math.abs(t) >= Math.abs(d) / 20) return { f, R, r, o };
    }
    const f = pool[0]; return { f, R: {}, r: compute(f, null, {}), o: DRILLOUT[f.id] || 0 };
  }
  const uHint = u => u === '%' ? '%' : u === 'bp' ? 'bp' : u === 'x' ? '×' : u === 'd' ? 'days' : u === 'y' ? 'years' : '';
  const toDisp = (x, u) => u === '%' ? x * 100 : u === 'bp' ? x * 10000 : x;
  /** Mark a typed answer. Within 0.5% counts (or 0.02 points for %, 1 bp, 0.005 otherwise), to allow for rounding. */
  function check(pick, typed) {
    const u = units(pick.f)[pick.o], t = toDisp(pick.r[pick.o], u);
    const s = String(typed == null ? '' : typed).replace(/[,%\s×]/g, ''), g = s === '' ? NaN : Number(s);
    const tol = Math.max(Math.abs(t) * 0.005, u === '%' ? 0.02 : u === 'bp' ? 1 : 0.005);
    return { ok: isFinite(g) && Math.abs(g - t) <= tol, given: g, typed: s, target: t, tol, unit: u };
  }
  /** The inputs a drill question shows, as [label, text] pairs. */
  function givens(pick) {
    const { f, R } = pick;
    return f.v.filter(([k]) => !(k === 'due' && R[k] == null && String((f.v.find(x => x[0] === 'due') || [])[2]) === '0')).map(([k, label, d, kind]) => {
      const r = R[k] != null ? R[k] : String(d);
      return [label, kind === '%' ? r + '%' : kind === 'P' ? items(r).map(x => x + '%').join(', ') : r];
    });
  }
  const askLabel = pick => { const l = outs(pick.f)[pick.o][0]; return l === 'Result' ? pick.f.n : l; };

  // ---------------------------------------------------------------- reconciler
  const RI = [['ebit', 'EBIT', 1200], ['t', 'Tax rate %', 25], ['dep', 'Depreciation / NCC', 300], ['int', 'Interest expense', 200], ['fcinv', 'FCInv (capex − sales)', 400], ['wcinv', 'WCInv (ΔNWC)', 100], ['nb', 'Net borrowing', 150], ['ni', 'Net income (blank = derive)', ''], ['cfo', 'CFO (blank = derive)', ''], ['ebitda', 'EBITDA (blank = derive)', '']];
  const reconDefaults = () => Object.assign(Object.fromEntries(RI.map(r => [r[0], String(r[2])])), { fin: false });
  /** Every FCFF and FCFE route from one set of inputs. Routes that disagree point at the mismatched input. */
  function reconcile(RS) {
    RS = Object.assign(reconDefaults(), RS || {});
    const n = k => Number(RS[k]) || 0, blank = k => String(RS[k]).trim() === '';
    const t = n('t') / 100, ebit = n('ebit'), dep = n('dep'), int = n('int'), fc = n('fcinv'), wc = n('wcinv'), nb = n('nb');
    const ni = blank('ni') ? (ebit - int) * (1 - t) : n('ni'), ebitda = blank('ebitda') ? ebit + dep : n('ebitda'), cfo = blank('cfo') ? ni + dep - wc + (RS.fin ? int : 0) : n('cfo');
    const A = [['From net income', 'NI + NCC + Int(1 − t) − FCInv − WCInv', ni + dep + int * (1 - t) - fc - wc], ['From CFO (textbook)', 'CFO + Int(1 − t) − FCInv', cfo + int * (1 - t) - fc]];
    if (RS.fin) A.push(['From CFO, interest in financing', 'CFO − Int × t − FCInv', cfo - int * t - fc]);
    A.push(['From EBIT', 'EBIT(1 − t) + Dep − FCInv − WCInv', ebit * (1 - t) + dep - fc - wc], ['From EBITDA', 'EBITDA(1 − t) + Dep × t − FCInv − WCInv', ebitda * (1 - t) + dep * t - fc - wc]);
    const fcff = A[0][2];
    const B = [['From FCFF', 'FCFF − Int(1 − t) + Net borrowing', fcff - int * (1 - t) + nb], ['From net income', 'NI + NCC − FCInv − WCInv + NB', ni + dep - fc - wc + nb], ['From CFO (textbook)', 'CFO − FCInv + NB', cfo - fc + nb]];
    if (RS.fin) B.push(['From CFO, interest in financing', 'CFO − Interest − FCInv + NB', cfo - int - fc + nb]);
    const same = x => Math.abs(x) < 0.005;
    const mark = (L, base) => L.map(([nm, fx, v]) => ({ nm, fx, v, gap: v - base, bad: !same(v - base) }));
    const routesA = mark(A, fcff), routesB = mark(B, B[0][2]);
    const bad = routesA.concat(routesB).filter(x => x.bad), why = [];
    if (bad.length) {
      if (RS.fin && routesA.some(x => x.bad && x.nm === 'From CFO (textbook)')) why.push('The textbook CFO route breaks by exactly the interest amount because CFO here excludes interest paid. Use the "interest in financing" row.');
      if (!blank('cfo')) why.push('NI vs CFO gap: there are non-cash items or working-capital lines missing from NCC or WCInv (provisions, other income, lease adjustments).');
      if (!blank('ni')) why.push('EBIT vs NI gap: there is non-operating income, or the tax rate differs from the effective rate on EBT.');
      if (!blank('ebitda')) why.push('EBITDA vs EBIT gap: the D&A you used in EBITDA differs from NCC.');
    }
    const onlyTxt = !!RS.fin && bad.length > 0 && bad.every(x => x.nm === 'From CFO (textbook)');
    return { fcff, fcfe: B[0][2], A: routesA, B: routesB, nBad: bad.length, why, onlyTxt, ni, cfo, ebitda };
  }

  // ---------------------------------------------------------------- links to the question bank
  /** Which formulas each Quant module of the study tree uses. Other topics link through a question's own `formulas` field. */
  const QM_LINKS = {
    '1.0.2': ['fv', 'pv'],
    '1.0.3': ['ear', 'continuous', 'periodicity-conversion'],
    '1.0.5': ['ear', 'periodicity-conversion', 'continuous'],
    '1.0.6': ['pv-annuity', 'fv-annuity', 'perpetuity', 'growing-perpetuity'],
    '1.0.7': ['npv', 'irr'],
    '1.1.1': ['hpr', 'geometric-mean', 'descriptive-stats'],
    '1.1.2': ['descriptive-stats'],
    '1.1.4': ['twr', 'mwr'],
    '1.1.5': ['cagr', 'continuous', 'fisher', 'return-components'],
    '1.1.6': ['margin-call'],
    '1.2.1': ['bond-price', 'ytm', 'spot-bond-price', 'ggm', 'preferred-value', 'forward-rate', 'fx-forward'],
    '1.3.1': ['descriptive-stats', 'geometric-mean'],
    '1.3.2': ['descriptive-stats'],
    '1.3.3': ['skew-kurtosis', 'covariance'],
    '1.4.1': ['scenario-value'],
    '1.4.2': ['bayes', 'scenario-value'],
    '1.4.3': ['bayes', 'scenario-value'],
    '1.5.1': ['two-asset-portfolio', 'covariance', 'min-variance', 'safety-first'],
    '1.6.2': ['z-score', 'safety-first'],
    '1.6.3': ['confidence-interval'],
    '1.6.4': ['continuous', 'z-score'],
    '1.8.1': ['confidence-interval'],
    '1.8.2': ['confidence-interval', 't-stat'],
    '1.9.1': ['t-stat', 'z-score'], '1.9.2': ['t-stat', 'z-score'], '1.9.3': ['t-stat', 'z-score'], '1.9.4': ['t-stat', 'z-score'], '1.9.5': ['t-stat', 'z-score'],
    '1.9A.1': ['regression'], '1.9A.2': ['regression'], '1.9A.3': ['regression'], '1.9A.4': ['regression']
  };
  /** Formula ids for a question: its own `formulas` field if it has one, otherwise its module's. Unknown ids are dropped. */
  function linksFor(q) {
    if (!q) return [];
    const own = Array.isArray(q.formulas) && q.formulas.length ? q.formulas : QM_LINKS[q.module] || [];
    return own.filter(id => byId[id]);
  }
  /** Module codes whose questions use formula `fid`. */
  const modulesFor = fid => Object.keys(QM_LINKS).filter(m => QM_LINKS[m].includes(fid));
  /** Ids of questions in `questions` that use formula `fid` (reported questions left out). */
  const questionsFor = (fid, questions) => (questions || []).filter(q => !q.reported && linksFor(q).includes(fid)).map(q => q.id);
  /** Keep only well-formed formula ids, at most 6, from an imported field (array or comma list). */
  function cleanIds(v) {
    const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\s]+/) : [];
    return [...new Set(list.map(x => String(x).trim().toLowerCase()).filter(x => /^[a-z0-9][a-z0-9-]{0,39}$/.test(x)))].slice(0, 6);
  }

  // ---------------------------------------------------------------- fluency schedule
  /**
   * Leitner boxes for formulas, on the same 1-3-7-14 day ladder as questions. A wrong answer or a timeout sends the
   * formula back to box 1, due tomorrow. A right answer inside exam pace moves it up a box; a right but slow one
   * keeps its box, because fluency means speed too.
   */
  function applyDrill(st, o) {
    st = Object.assign({ id: o.id, box: 0, due: null, n: 0, ok: 0, secs: 0, last: null, lastDay: null }, st || {});
    st.n++; st.secs += Math.max(0, Math.round(o.secs || 0)); st.lastDay = o.today;
    const pace = o.pace || config.PACE_SEC, ladder = config.LEITNER_DAYS;
    if (o.ok) {
      st.ok++; st.last = o.secs <= pace ? 'fast' : 'slow';
      if (o.secs <= pace || !st.box) st.box = Math.min(ladder.length, (st.box || 0) + 1);
      st.due = util.addDays(o.today, ladder[st.box - 1]);
    } else { st.last = o.timeout ? 'timeout' : 'wrong'; st.box = 1; st.due = util.addDays(o.today, 1); }
    return st;
  }
  const dueIds = (stats, today) => Object.values(stats || {}).filter(s => byId[s.id] && s.due && s.due <= today).map(s => s.id);
  function summary(stats, today) {
    const L = Object.values(stats || {}).filter(s => byId[s.id]);
    const n = L.reduce((a, s) => a + s.n, 0), ok = L.reduce((a, s) => a + s.ok, 0), secs = L.reduce((a, s) => a + s.secs, 0);
    return { practised: L.length, n, ok, acc: n ? ok / n : null, avgSec: n ? Math.round(secs / n) : null, due: dueIds(stats, today).length, mastered: L.filter(s => s.box >= config.LEITNER_DAYS.length).length };
  }

  return {
    CAT, F, TOP, TOPIC, LEVELS, byId, count: F.length,
    items, raw, values, outs, units, compute, finite, nf, fmt,
    layout, tsv, benchTSV, resultFormulas, keySteps, kbHTML, SETUP, hasBA: id => !!BA[id],
    grpKey, grpLabel, filter, topicOf,
    drillPick, check, givens, askLabel, uHint, toDisp,
    RI, reconDefaults, reconcile,
    QM_LINKS, linksFor, modulesFor, questionsFor, cleanIds,
    applyDrill, dueIds, summary
  };
});
