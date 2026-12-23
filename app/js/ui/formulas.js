/* Formulas tab: the Finance Formula Bench, built into the booklet. A live calculator for every formula with its
   BA II Plus keystrokes and a ready Excel block, a speed drill with its own spaced repetition, a workbench that
   stacks Excel blocks into one sheet, and the FCFF/FCFE reconciler. Formulas link both ways with the question
   bank: a formula opens the questions that use it, and a solved question opens its formulas (App.openFormula).
   Saved values, the workbench and drill results live in the database (kv formulaBench and formulaStats), so they
   are in every backup. */
(function () {
  'use strict';
  const { util, config, db, formulas: fx } = window.CFA;
  const App = window.App, esc = util.esc;

  // ---------------------------------------------------------------- state
  const DEF = { vals: {}, bench: ['pv-annuity', 'bond-price', 'wacc', 'fcff-ni'], mode: 'cell', lvl: 'L1', tab: 'ba', cat: 'all', q: '', sel: 'pv-annuity', recon: null };
  const st = () => {
    const S = App.data.fx = Object.assign({}, DEF, App.data.fx || {});
    S.bench = (S.bench || []).filter(id => fx.byId[id]);
    if (!fx.byId[S.sel]) S.sel = DEF.sel;
    return S;
  };
  let saveT = null;
  const flush = () => { clearTimeout(saveT); saveT = null; return db.setKV('formulaBench', App.data.fx).catch(e => console.error(e)); };
  const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 300); };
  const stats = () => App.data.fxStats || (App.data.fxStats = {});
  const saveStats = () => db.setKV('formulaStats', stats()).catch(e => console.error(e));
  /** Which pane shows, and the speed-drill session; both survive moving around the app. */
  const V = { view: 'form' };
  const DR = { cur: null, timer: null, n: 0, ok: 0, secs: 0, missed: [], pool: 'list', ids: [], idsLabel: '' };
  App.fxDrillState = () => DR; // read by the click-through test

  // ---------------------------------------------------------------- shared pieces
  const topicChip = f => esc(fx.grpLabel('t:' + f.tk, App.settings().topics));
  function tagHTML(f) {
    if (f.l === 'P') return '<span class="chip">Practitioner</span>';
    if (f.l === 'L1' && f.tk) return `<span class="chip coral">CFA L1 · 2027</span><span class="chip">${topicChip(f)}</span>${f.unc ? '<span class="chip soon" title="The module title fits, but the learning outcome could not be confirmed. Check it against your curriculum.">Placement unconfirmed</span>' : ''}`;
    return `<span class="chip coral">CFA ${esc(f.l)}</span><span class="chip">${esc(f.t)}</span>${f.l === 'L2' ? '<span class="chip soon">Beyond Level I</span>' : ''}`;
  }
  function insHTML(f, pfx) {
    const S = st();
    return f.v.map(vr => {
      const [k, lab, , kind] = vr, list = kind === 'L' || kind === 'P';
      return `<div class="fx-fld${list ? ' wide' : ''}"><label for="${pfx}-${esc(k)}">${esc(lab)}</label><div class="fx-iw"><input type="text" id="${pfx}-${esc(k)}" data-k="${esc(k)}" value="${esc(fx.raw(f, vr, S.vals))}" inputmode="${list ? 'text' : 'decimal'}" autocomplete="off" spellcheck="false">${kind === '%' || kind === 'P' ? '<span class="u">%</span>' : ''}</div></div>`;
    }).join('');
  }
  function resHTML(f) {
    const r = fx.compute(f, st().vals), u = fx.units(f), o = fx.outs(f);
    return `<span class="lbl">${esc(o[0][0])}</span><div class="fx-big num">${esc(fx.fmt(r[0], u[0]))}</div>${o.slice(1).map((x, i) => `<div class="fx-row"><span>${esc(x[0])}</span><b class="num">${esc(fx.fmt(r[i + 1], u[i + 1]))}</b></div>`).join('')}${fx.finite(r) ? '' : '<p class="note warn">Check the inputs: a value is missing, or the maths is undefined (for example r ≤ g, or a zero denominator).</p>'}`;
  }
  const stepsHTML = steps => (steps || []).map(x => `<li><span>${fx.kbHTML(x)}</span></li>`).join('');
  const setVal = (f, k, v) => { const S = st(); (S.vals[f.id] = S.vals[f.id] || {})[k] = v; save(); };
  const inTree = code => config.moduleIndex(App.settings().tree).has(code);
  const fluencyLine = id => {
    const s = stats()[id]; if (!s) return 'Not speed-drilled yet.';
    return `Speed drill: ${s.ok} of ${s.n} right, ${Math.round(s.secs / s.n)} s on average, box ${s.box} of ${config.LEITNER_DAYS.length}${s.due ? `, next due ${esc(new Date(util.parseDay(s.due)).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }))}` : ''}.`;
  };

  /** Popup calculator for a formula, opened from a solved question. Shares saved values with the Formulas tab. */
  App.openFormula = async function (id) {
    const f = fx.byId[id]; if (!f) return;
    if (document.body.classList.contains('exam')) { App.toast('Formulas stay closed during a mock, as in the exam hall.', true); return; }
    const hasBA = fx.hasBA(id);
    const body = `<div class="fx-tags">${tagHTML(f)}</div><p class="fx-f">${esc(f.f)}</p>
      <div class="fx-pop"><div class="fx-res" id="fxpres">${resHTML(f)}</div><div class="fx-ins">${insHTML(f, 'fxp')}</div></div>
      ${hasBA ? `<details class="fx-pba"><summary>BA II Plus keystrokes</summary><ol class="fx-ba" id="fxpba">${stepsHTML(fx.keySteps(f, st().vals))}</ol></details>` : ''}
      <p class="note"><b>Watch out:</b> ${esc(f.tip)}</p>`;
    const v = await App.dialog({
      title: f.n, body, buttons: [{ label: 'Close', value: 'cancel', cls: 'ghost' }, { label: 'Open in Formulas', value: 'open', cls: 'solid' }],
      onOpen: d => {
        d.querySelector('form').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); });
        d.querySelector('.fx-pop').addEventListener('input', e => {
          const k = e.target.dataset.k; if (!k) return;
          setVal(f, k, e.target.value);
          d.querySelector('#fxpres').innerHTML = resHTML(f);
          const ba = d.querySelector('#fxpba'); if (ba) ba.innerHTML = stepsHTML(fx.keySteps(f, st().vals));
        });
      }
    });
    flush();
    if (v === 'open') App.go('formulas', { id });
  };
  // Formula chips anywhere in the app (solutions, mistake log) open the popup.
  document.addEventListener('click', e => { const b = e.target.closest('[data-fx]'); if (b) { e.preventDefault(); App.openFormula(b.dataset.fx); } });
  /** Formula ids for a question. Attempts saved before 1.3.1 kept no formula list, so the bank's copy fills it in. */
  App.formulasOf = q => fx.linksFor(q && !(q.formulas && q.formulas.length) && App.qById(q.id) || q);
  /** Chips for the formulas a question uses, for solutions and the mistake log. */
  App.formulaChips = function (q, label) {
    const ids = App.formulasOf(q); if (!ids.length) return '';
    return `<div class="fx-links"><span class="lbl">${esc(label || 'Formulas')}</span>${ids.map(id => `<button type="button" class="fx-chip" data-fx="${esc(id)}" title="Open the calculator and keystrokes">${esc(fx.byId[id].n)}</button>`).join('')}</div>`;
  };

  /** Practise the bank's questions that use a formula: a booklet drill of up to 10, unseen ones first. */
  async function practise(fid) {
    const f = fx.byId[fid], ids = fx.questionsFor(fid, App.data.questions);
    if (!ids.length) {
      const mods = fx.modulesFor(fid).filter(inTree);
      const where = mods.length
        ? `<p>Questions in ${mods.map(m => `<b>${esc(App.moduleLabel(m))}</b>`).join(', ')} link here by themselves. Ask Claude for some: the prompt asks it to tag each question with the formulas it uses.</p>`
        : `<p>Only Quantitative Methods questions link to formulas by module. Questions on ${esc(f.t || 'this topic')} link here when their import line says which formula they use, like <code>"formulas": ["${esc(fid)}"]</code>.</p>`;
      const v = await App.dialog({ title: 'No questions use this formula yet', body: where, buttons: [{ label: 'Close', value: 'cancel', cls: mods.length ? 'ghost' : 'solid' }].concat(mods.length ? [{ label: 'Ask Claude for questions', value: 'fill', cls: 'solid' }] : []) });
      if (v === 'fill') App.go('import', { module: mods[0] });
      return;
    }
    const seen = id => { const s = App.data.stats.get(id); return s && s.seen ? 1 : 0; };
    const qs = util.shuffle(ids).sort((a, b) => seen(a) - seen(b)).slice(0, 10).map(App.qById).filter(Boolean);
    const n = qs.length;
    App.newSession({ kind: 'drill', title: `Formula drill · ${f.n} · ${n}`, view: 'booklet', reveal: 'each', timed: false, parts: [{ from: 0, to: n, totalMs: null }], questions: util.shuffle(qs), config: { from: 'formulas', formula: fid } });
  }

  // ---------------------------------------------------------------- the view
  App.views.formulas = function (view, params) {
    params = params || {};
    const S = st();
    if (params.id && fx.byId[params.id]) {
      S.sel = params.id; V.view = 'form';
      if (!fx.filter(S).some(f => f.id === params.id)) { S.q = ''; S.cat = 'all'; S.lvl = fx.byId[params.id].l === 'L1' ? 'L1' : 'all'; }
    }
    if (params.mode) V.view = params.mode;
    if (params.ids) { DR.ids = params.ids.filter(id => fx.byId[id]); DR.idsLabel = params.label || 'your selection'; DR.pool = DR.ids.length ? 'ids' : 'list'; }
    if (params.pool) DR.pool = params.pool;
    if (DR.pool === 'ids' && !DR.ids.length) DR.pool = 'list';

    const lvlBtns = fx.LEVELS.map(([v, l], i) => `<button type="button" data-lvl="${v}" aria-pressed="${S.lvl === v}" title="${esc(l)} (${i + 1})">${esc(l)}</button>`).join('');
    const cats = [['all', 'All categories']].concat(Object.entries(fx.CAT)).map(([k, v]) => `<option value="${esc(k)}" ${S.cat === k ? 'selected' : ''}>${esc(v)}</option>`).join('');
    view.innerHTML = `
      <div class="page-h"><h2>Formulas</h2><p>A live calculator, BA II Plus keystrokes and an Excel block for every formula.</p>
        <div class="acts"><div class="fx-modes" role="tablist" aria-label="Formula tools">
          <button type="button" role="tab" data-v="form">Formulas</button><button type="button" role="tab" data-v="drill">Speed drill<span class="badge" id="fxdue" hidden></span></button><button type="button" role="tab" data-v="bench">Workbench<span class="badge" id="fxbn"></span></button><button type="button" role="tab" data-v="recon">Reconciler</button></div>
          <button type="button" class="btn sm ghost" data-keys title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">?</button></div></div>
      <div class="fx-wrap">
        <aside class="sheet fx-side" aria-label="Formula list">
          <input type="search" id="fxq" placeholder="Search names, symbols, topics  ( / )" value="${esc(S.q)}" aria-label="Search formulas" autocomplete="off" spellcheck="false">
          <div class="fx-lvl" role="group" aria-label="Level">${lvlBtns}</div>
          <select id="fxcat" aria-label="Category">${cats}</select>
          <p class="small mute fx-cnt" id="fxcnt"></p>
          <div class="fx-list" id="fxlist"></div>
        </aside>
        <section class="fx-pane" id="fxpane" aria-live="polite"></section>
      </div>`;
    const $ = s => view.querySelector(s);
    const pane = $('#fxpane');
    const list = () => fx.filter(S);

    // ---- list
    function renderList() {
      const L = list(), today = util.dayKey(), sts = stats();
      $('#fxcnt').textContent = `${L.length} of ${fx.count} formulas` + (S.lvl === 'L1' ? ' · Level I, in curriculum order' : '');
      if (!L.length) { $('#fxlist').innerHTML = '<p class="empty">No formula matches. Try a shorter word, or clear the filters.</p>'; return; }
      let h = '', last = '';
      for (const f of L) {
        const g = fx.grpKey(f, S.lvl);
        if (g !== last) { h += `<div class="fx-grp">${esc(fx.grpLabel(g, App.settings().topics))}</div>`; last = g; }
        const s = sts[f.id], mark = s ? (s.due && s.due <= today ? '<i class="fx-dot due" title="Due for a speed drill"></i>' : s.box >= config.LEITNER_DAYS.length ? '<i class="fx-dot ok" title="Fluent: top box"></i>' : '') : '';
        h += `<div class="fx-card${f.id === S.sel ? ' on' : ''}" draggable="true" data-id="${esc(f.id)}"><button type="button" class="fx-open" data-open="${esc(f.id)}"><b>${esc(f.n)}${mark}</b><span>${esc(f.f)}</span></button><button type="button" class="fx-add" data-add="${esc(f.id)}" aria-label="Add ${esc(f.n)} to the workbench" title="Add to the workbench (A)">${S.bench.includes(f.id) ? '✓' : '+'}</button></div>`;
      }
      $('#fxlist').innerHTML = h;
    }
    const scrollToSel = () => { const c = $('.fx-card.on'); if (c) c.scrollIntoView({ block: 'nearest' }); };
    function badges() {
      const due = fx.dueIds(stats(), util.dayKey()).length, d = $('#fxdue'), b = $('#fxbn');
      d.textContent = due; d.hidden = !due; d.title = due + ' due'; b.textContent = S.bench.length; b.hidden = !S.bench.length;
    }

    // ---- panes
    function setView(v) {
      if (v !== 'drill') stopTimer();
      V.view = v;
      view.querySelectorAll('.fx-modes [data-v]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.v === v)));
      ({ form: renderDetail, drill: renderDrill, bench: renderBench, recon: renderRecon })[v]();
      App.applyWidths(pane);
    }

    function renderDetail() {
      const f = fx.byId[S.sel], hasBA = fx.hasBA(f.id), tab = S.tab === 'ba' && !hasBA ? 'xl' : S.tab;
      const qn = fx.questionsFor(f.id, App.data.questions).length, mods = fx.modulesFor(f.id).filter(inTree);
      const T = (id, lab, k) => `<button type="button" role="tab" data-t="${id}" aria-selected="${tab === id}">${lab}<kbd>${k}</kbd></button>`;
      const rel = (f.rel || []).filter(id => fx.byId[id]).map(id => `<button type="button" class="fx-chip" data-open="${esc(id)}">${esc(fx.byId[id].n)}</button>`).join('');
      pane.innerHTML = `<article class="sheet fx-detail">
        <div class="fx-dh"><div><h3>${esc(f.n)}</h3><div class="fx-tags">${tagHTML(f)}</div></div>
          <div class="acts"><button type="button" class="btn sm" data-add="${esc(f.id)}">${S.bench.includes(f.id) ? '✓ In workbench' : '+ Workbench'}</button><button type="button" class="btn sm solid" data-practise="${esc(f.id)}">Practise questions${qn ? ` (${qn})` : ''}</button></div></div>
        <p class="fx-f">${esc(f.f)}</p>
        <div class="fx-body">
          <div class="fx-calc"><div class="fx-res" id="fxres"></div><div class="fx-ins" id="fxins">${insHTML(f, 'fxi')}</div>
            <button type="button" class="linkish small" data-reset>Back to the worked example</button></div>
          <div class="fx-tabsbox"><div class="fx-tabs" role="tablist" aria-label="Detail">${hasBA ? T('ba', 'BA II Plus', 'B') : ''}${T('xl', 'Excel', 'E')}${T('notes', 'Notes', 'O')}</div>
            ${hasBA ? `<div class="fx-tp" data-tp="ba" ${tab === 'ba' ? '' : 'hidden'}><ol class="fx-ba" id="fxba"></ol>
              <details class="fx-setup"><summary>One-time setup, and the calculator traps that cost marks</summary><ul>${fx.SETUP.map(x => `<li>${fx.kbHTML(x)}</li>`).join('')}</ul></details></div>` : ''}
            <div class="fx-tp" data-tp="xl" ${tab === 'xl' ? '' : 'hidden'}>
              <div class="acts fx-xbar"><div class="fx-seg" role="group" aria-label="References"><button type="button" data-m="cell" aria-pressed="${S.mode === 'cell'}">Cell refs</button><button type="button" data-m="name" aria-pressed="${S.mode === 'name'}">Named ranges</button></div>
                <button type="button" class="btn sm solid" data-cpb>Copy block</button><button type="button" class="btn sm" data-cpf>Copy formula</button></div>
              <div class="fx-scroll" id="fxxl"></div><p class="note">${S.mode === 'cell' ? 'Paste the block into cell A1 of a blank sheet. Labels land in column A, inputs and formulas in column B, and the references already point to the right cells.' : 'Select each input cell (or a list range), type its name in the Name Box left of the formula bar, and press Enter. Then the formula reads like the textbook. The companion workbook, Finance Formula Bench.xlsx, has every name defined already.'}</p></div>
            <div class="fx-tp" data-tp="notes" ${tab === 'notes' ? '' : 'hidden'}>
              <div class="fx-watch"><span class="lbl">Watch out</span><p>${esc(f.tip)}</p>${/^(fcff|fcfe)-/.test(f.id) ? '<p><button type="button" class="linkish" data-v="recon">Run every route in the reconciler →</button></p>' : ''}</div>
              ${f.mod ? `<p class="small">2027 module: <b>${esc(f.mod)}</b>${f.unc ? '. The title fits, but the learning outcome could not be confirmed, so check it against your curriculum.' : ''}</p>` : ''}
              <p class="small"><b>In your booklet:</b> ${mods.length ? `used in ${mods.map(m => esc(App.moduleLabel(m))).join('; ')}. ` : ''}${qn ? `${qn} question${qn === 1 ? '' : 's'} in your bank use${qn === 1 ? 's' : ''} it.` : 'no questions in your bank use it yet.'} ${fluencyLine(f.id)}</p>
              ${rel ? `<div class="fx-links"><span class="lbl">Related</span>${rel}</div>` : ''}
              ${hasBA ? '' : '<p class="note">No BA II Plus worksheet needed here: it is plain arithmetic on the keypad.</p>'}
              <p class="note">Id for question imports: <code>${esc(f.id)}</code></p></div>
          </div></div></article>`;
      updateCalc();
    }
    function updateCalc() {
      const f = fx.byId[S.sel], r = fx.compute(f, S.vals), u = fx.units(f);
      $('#fxres').innerHTML = resHTML(f);
      const ba = $('#fxba'); if (ba) ba.innerHTML = stepsHTML(fx.keySteps(f, S.vals));
      const rows = fx.layout(f, 1, S.mode, S.vals);
      $('#fxxl').innerHTML = `<table class="fx-sheet"><thead><tr><th></th><th>A</th><th>B</th><th>Shows</th>${S.mode === 'name' ? '<th>Name for B</th>' : ''}</tr></thead><tbody>${rows.map(x => `<tr class="${x.res != null ? 'r' : ''}"><td class="rn">${x.n}</td><td class="${x.t ? 't' : ''}">${esc(x.a)}</td><td>${x.res != null ? `<code>${esc(x.b)}</code>` : esc(x.b)}</td><td class="num">${x.res != null ? esc(fx.fmt(r[x.res], u[x.res])) : ''}</td>${S.mode === 'name' ? `<td>${x.nm ? `<code>${esc(x.nm)}</code>` : ''}</td>` : ''}</tr>`).join('')}</tbody></table>`;
    }
    function setTab(t) {
      if (V.view !== 'form') setView('form');
      if (t === 'ba' && !fx.hasBA(S.sel)) { App.toast('No BA II Plus steps here: it is plain arithmetic.'); return; }
      S.tab = t; save();
      pane.querySelectorAll('.fx-tabs [data-t]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === t)));
      pane.querySelectorAll('[data-tp]').forEach(p => { p.hidden = p.dataset.tp !== t; });
    }
    function select(id) {
      if (!fx.byId[id]) return;
      S.sel = id; save(); renderList(); setView('form'); scrollToSel();
    }
    function step(d) {
      const L = list(); if (!L.length) return;
      let i = L.findIndex(f => f.id === S.sel); i = i < 0 ? (d > 0 ? 0 : L.length - 1) : (i + d + L.length) % L.length;
      select(L[i].id); const b = $('.fx-card.on .fx-open'); if (b) b.focus({ preventScroll: true });
    }
    function addBench(id) {
      if (!fx.byId[id]) return false;
      if (S.bench.includes(id)) return false;
      S.bench.push(id); save(); renderList(); badges();
      if (V.view === 'form' || V.view === 'bench') setView(V.view);
      return true;
    }
    const copyBlock = () => App.copy(fx.tsv(fx.layout(fx.byId[S.sel], 1, S.mode, S.vals)), 'Excel block copied. Paste it into cell A1.');
    const copyFormula = () => { const r = fx.resultFormulas(fx.byId[S.sel], S.mode, S.vals); App.copy(r.join('\n'), r.length > 1 ? 'All result formulas copied, one per line' : 'Formula copied'); };
    const copyBench = () => S.bench.length ? App.copy(fx.benchTSV(S.bench, S.vals), `Copied ${S.bench.length} blocks as one sheet. Paste into A1 of a blank sheet.`) : App.toast('The workbench is empty');

    // ---- workbench
    function renderBench() {
      let start = 1; const blocks = S.bench.map(id => { const f = fx.byId[id], rows = fx.layout(f, start, 'cell', S.vals); start = rows[rows.length - 1].n + 2; return { f, rows, r: fx.compute(f, S.vals) }; });
      pane.innerHTML = `<article class="sheet fx-bench"><h3>Workbench</h3>
        <p class="small">Stack the formulas you need into one sheet. Copy it, then paste into cell A1 of a blank Excel sheet: each block lands on its own rows with its references already shifted. Drag a formula here, or press + beside it.</p>
        <div class="fx-drop" id="fxdrop">${S.bench.length ? S.bench.map(id => `<span class="fx-bchip"><button type="button" data-open="${esc(id)}">${esc(fx.byId[id].n)}</button><button type="button" class="x" data-rm="${esc(id)}" aria-label="Remove ${esc(fx.byId[id].n)}">×</button></span>`).join('') : '<span class="small mute">Empty. Drag a formula card here, or press + next to any formula.</span>'}</div>
        <div class="acts"><button type="button" class="btn solid" data-copyall ${S.bench.length ? '' : 'disabled'}>Copy as one sheet</button><button type="button" class="btn ghost" data-clearb ${S.bench.length ? '' : 'disabled'}>Clear</button></div>
        ${blocks.length ? `<div class="fx-scroll"><table class="fx-sheet"><thead><tr><th></th><th>A</th><th>B</th><th>Shows</th></tr></thead><tbody>${blocks.map(({ f, rows, r }) => rows.map(x => `<tr class="${x.res != null ? 'r' : ''}"><td class="rn">${x.n}</td><td class="${x.t ? 't' : ''}">${esc(x.a)}</td><td>${x.res != null ? `<code>${esc(x.b)}</code>` : esc(x.b)}</td><td class="num">${x.res != null ? esc(fx.fmt(r[x.res], fx.units(f)[x.res])) : ''}</td></tr>`).join('') + '<tr class="gap"><td class="rn"></td><td colspan="3"></td></tr>').join('')}</tbody></table></div>` : ''}
        <p class="note">Values come from each formula's calculator, so change an input there and the sheet follows.</p></article>`;
      const drop = $('#fxdrop');
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); addBench(e.dataTransfer.getData('text/plain')); });
    }

    // ---- reconciler
    function renderRecon() {
      const RS = S.recon = Object.assign(fx.reconDefaults(), S.recon || {});
      pane.innerHTML = `<article class="sheet fx-recon"><h3>FCFF and FCFE reconciler</h3>
        <p class="small">One company's numbers, every textbook route. They should all land on the same FCFF and FCFE. When one does not, the gap points at the input that is off.</p>
        <div class="fx-rgrid"><div class="fx-rins">${fx.RI.map(([k, l]) => `<div class="fx-fld"><label for="fxr-${k}">${esc(l)}</label><div class="fx-iw"><input type="text" id="fxr-${k}" data-r="${k}" inputmode="decimal" value="${esc(RS[k])}" autocomplete="off"></div></div>`).join('')}
          ${App.ui.chk('fxfin', '1', 'Interest paid sits in financing activities (common under Ind AS and IFRS), so CFO excludes it', RS.fin)}</div>
          <div id="fxrout"></div></div></article>`;
      reconOut();
    }
    function reconOut() {
      const o = fx.reconcile(S.recon), nf2 = x => esc(fx.nf(x, 2));
      const bars = L => { const mx = Math.max(...L.map(x => Math.abs(x.v))) || 1; return L.map(x => `<div class="fx-route${x.bad ? ' bad' : ''}"><div class="nm">${esc(x.nm)}<small>${esc(x.fx)}</small></div><div class="track"><div class="fill" data-w="${Math.max(2, Math.abs(x.v) / mx * 100)}"></div></div><div class="v num">${nf2(x.v)}${x.bad ? `<small>${x.gap > 0 ? '+' : ''}${nf2(x.gap)} vs the first route</small>` : ''}</div></div>`).join(''); };
      const verdict = o.onlyTxt ? `Only the textbook CFO routes break, by exactly the interest. The other routes agree: FCFF = ${nf2(o.fcff)}` : o.nBad ? `${o.nBad} route${o.nBad > 1 ? 's' : ''} disagree. Find the mismatched input.` : `All routes agree. FCFF = ${nf2(o.fcff)}, FCFE = ${nf2(o.fcfe)}`;
      const out = $('#fxrout');
      out.innerHTML = `<p class="verdict ${o.nBad && !o.onlyTxt ? 'no' : 'ok'}">${verdict}</p>${o.why.map(w => `<p class="note">${esc(w)}</p>`).join('')}<span class="lbl fx-rh">FCFF</span>${bars(o.A)}<span class="lbl fx-rh">FCFE</span>${bars(o.B)}<p class="note">Derived: NI = ${nf2(o.ni)} · CFO = ${nf2(o.cfo)} · EBITDA = ${nf2(o.ebitda)}</p>`;
      App.applyWidths(out);
    }

    // ---- speed drill
    const LIMIT = config.PACE_SEC;
    const elapsed = t0 => (Date.now() - t0) / 1000 * (App.info.timeScale || 1);
    function stopTimer() { clearInterval(DR.timer); DR.timer = null; if (DR.cur && !DR.cur.done) DR.cur = null; }
    function poolList() {
      if (DR.pool === 'due') { const due = new Set(fx.dueIds(stats(), util.dayKey())); return fx.F.filter(f => due.has(f.id)); }
      if (DR.pool === 'ids') return DR.ids.map(id => fx.byId[id]).filter(Boolean);
      return list();
    }
    const scoreHTML = () => DR.n ? `<span class="chip blue">${DR.ok} / ${DR.n} right</span><span class="chip">${Math.round(DR.secs / DR.n)} s average</span>` : '';
    function renderDrill() {
      if (DR.cur) return renderQuestion();
      const sm = fx.summary(stats(), util.dayKey()), nList = list().length, nDue = sm.due;
      const opts = [['list', `Current list (${nList})`], ['due', `Due for review (${nDue})`]].concat(DR.ids.length ? [['ids', `${DR.idsLabel} (${DR.ids.length})`]] : []);
      const P = poolList().length;
      const missed = [...new Set(DR.missed)].filter(id => fx.byId[id]);
      pane.innerHTML = `<article class="sheet fx-drill"><h3>Speed drill</h3>
        <p class="small">One formula at a time with fresh numbers, against the ${LIMIT}-second exam pace. Answers within 0.5% count, to allow for rounding. Each result goes into the formula's own review schedule: a miss comes back tomorrow, a fast right answer moves it up a box.</p>
        <span class="lbl">Draw from</span><div class="row">${App.ui.seg('fxpool', opts, DR.pool)}</div>
        ${DR.pool === 'list' ? `<p class="note">The list on the left, with its level, category and search. Narrow it to drill one topic.</p>` : ''}
        <div class="acts fx-dgo"><button type="button" class="go" data-dstart ${P ? '' : 'disabled'}>Start drill</button><span class="small mute">${P ? `${P} formula${P === 1 ? '' : 's'} in the pool · press <kbd>D</kbd>` : DR.pool === 'due' ? 'Nothing due today.' : 'No formulas in this pool.'}</span></div>
        ${DR.n ? `<div class="fx-dscore"><span class="lbl">This session</span>${scoreHTML()}</div>` : ''}
        ${missed.length ? `<div class="fx-links"><span class="lbl">Missed this session</span>${missed.map(id => `<button type="button" class="fx-chip" data-open="${esc(id)}">${esc(fx.byId[id].n)}</button>`).join('')}</div>` : ''}
        <div class="fx-facts"><div><b class="num">${sm.practised}</b><span>formulas practised</span></div><div><b class="num">${sm.acc == null ? '–' : Math.round(sm.acc * 100) + '%'}</b><span>right, all time</span></div><div><b class="num">${sm.avgSec == null ? '–' : sm.avgSec + ' s'}</b><span>average time</span></div><div><b class="num">${sm.mastered}</b><span>in the top box</span></div></div>
      </article>`;
    }
    function drillNext() {
      stopTimer();
      const pk = fx.drillPick(poolList());
      if (!pk) { DR.cur = null; renderDrill(); return; }
      DR.cur = Object.assign(pk, { t0: Date.now(), done: false });
      renderQuestion();
    }
    function renderQuestion() {
      const D = DR.cur, f = D.f, u = fx.units(f)[D.o], hint = fx.uHint(u);
      pane.innerHTML = `<article class="sheet fx-drill">
        <div class="fx-dtop"><span class="small mute">Question ${DR.n + (D.done ? 0 : 1)}</span>${scoreHTML()}</div>
        <div class="fx-dhead"><h3>${esc(f.n)}</h3><span class="fx-clock num" id="fxclock">${LIMIT}</span></div>
        <div class="track fx-tbar" id="fxtbar"><div class="fill" id="fxbar" data-w="100"></div></div>
        <p class="fx-stem">Compute <b>${esc(fx.askLabel(D))}</b>${hint ? ` (answer in ${esc(hint)})` : ''}.</p>
        <table class="fx-given"><tbody>${fx.givens(D).map(([l, v]) => `<tr><td>${esc(l)}</td><td class="num">${esc(v)}</td></tr>`).join('')}</tbody></table>
        <div class="fx-ans"><div class="fx-iw"><input type="text" id="fxans" inputmode="decimal" autocomplete="off" placeholder="Your answer" aria-label="Your answer">${hint ? `<span class="u">${esc(hint)}</span>` : ''}</div>
          <button type="button" class="btn solid" data-dcheck>Check <kbd>Enter</kbd></button><button type="button" class="btn ghost" data-dgive>Show answer</button></div>
        <div id="fxdres"></div></article>`;
      App.applyWidths(pane);
      if (D.done) return showVerdict();
      $('#fxans').focus({ preventScroll: true });
      DR.timer = setInterval(tick, 250); tick();
    }
    function tick() {
      const D = DR.cur, c = $('#fxclock'), b = $('#fxbar');
      if (!D || D.done || !c) { clearInterval(DR.timer); return; }
      const left = LIMIT - elapsed(D.t0);
      c.textContent = Math.max(0, Math.ceil(left));
      b.style.width = Math.max(0, left / LIMIT * 100) + '%';
      const low = left <= 15; c.classList.toggle('low', low); $('#fxtbar').classList.toggle('low', low);
      if (left <= 0) drillCheck(true);
    }
    function drillCheck(timeout, gave) {
      const D = DR.cur; if (!D || D.done) return;
      clearInterval(DR.timer); DR.timer = null;
      const typed = gave ? '' : $('#fxans').value, m = fx.check(D, typed), ok = !timeout && !gave && m.ok;
      const secs = Math.min(LIMIT, Math.round(elapsed(D.t0)));
      Object.assign(D, { done: true, ok, gave: !!gave, timeout: !!timeout && !gave, typed: m.typed, given: m.given, secs });
      DR.n++; DR.secs += secs; if (ok) DR.ok++; else DR.missed.push(D.f.id);
      stats()[D.f.id] = fx.applyDrill(stats()[D.f.id], { id: D.f.id, ok, secs, timeout: D.timeout, today: util.dayKey() });
      saveStats(); badges(); renderList();
      showVerdict();
    }
    function showVerdict() {
      const D = DR.cur, f = D.f, u = fx.units(f)[D.o], hint = fx.uHint(u);
      const top = pane.querySelector('.fx-dtop'); if (top) top.innerHTML = `<span class="small mute">Question ${DR.n}</span>${scoreHTML()}`;
      ['#fxans'].forEach(s => { const el = $(s); if (el) { el.disabled = true; if (D.typed) el.value = D.typed; } });
      pane.querySelectorAll('[data-dcheck],[data-dgive]').forEach(b => { b.disabled = true; });
      const c = $('#fxclock'); if (c) c.textContent = D.secs;
      const steps = fx.keySteps(f, null, D.R);
      const head = D.ok ? 'Right' : D.gave ? 'The answer' : D.timeout ? "Time's up" : isFinite(D.given) ? 'Not quite' : 'The answer';
      $('#fxdres').innerHTML = `<div class="fx-verdict ${D.ok ? 'ok' : 'no'}"><p class="verdict ${D.ok ? 'ok' : 'no'}">${head}: ${esc(fx.fmt(D.r[D.o], u))}</p>
          ${isFinite(D.given) && !D.ok ? `<p class="small">You entered ${esc(D.typed)}${hint ? ' ' + esc(hint) : ''}. Answers within 0.5% count.</p>` : ''}
          <p class="small mute">${D.secs} s${D.ok ? (D.secs <= 60 ? ', well inside exam pace' : D.secs <= LIMIT ? ', inside exam pace' : '') : ''}. ${D.ok ? 'It moves up a box in your formula reviews.' : 'It comes back for review tomorrow.'}</p></div>
        ${steps ? `<span class="lbl">BA II Plus</span><ol class="fx-ba">${stepsHTML(steps)}</ol>` : `<p class="fx-f">${esc(f.f)}</p>`}
        <div class="acts"><button type="button" class="btn solid" data-dnext>Next question <kbd>Enter</kbd></button><button type="button" class="btn" data-open="${esc(f.id)}">Open this formula</button><button type="button" class="btn ghost" data-dend>End drill</button></div>`;
      const nb = pane.querySelector('[data-dnext]'); if (nb) nb.focus({ preventScroll: true });
    }
    function endDrill() { stopTimer(); DR.cur = null; renderDrill(); }

    // ---- keyboard shortcuts (this screen only)
    const KEYS = [['/ or Ctrl+K', 'Search'], ['J / K, ↑ / ↓ in the list', 'Next / previous formula'], ['[ / ]', 'Previous / next category'], ['1 to 5', 'Level: Level I, CFA only, All, Level II, Practitioner'], ['I', 'Type in the inputs'], ['B / E / O', 'BA II Plus / Excel / Notes'], ['C', 'Copy the Excel block'], ['F', 'Copy the result formula'], ['N', 'Cell references or named ranges'], ['A', 'Add to the workbench'], ['Shift+C', 'Copy the workbench as one sheet'], ['D', 'Speed drill: start'], ['W / R', 'Workbench / Reconciler'], ['Esc', 'Clear the search, or back to the formulas'], ['?', 'This list']];
    function showKeys() { App.dialog({ title: 'Keyboard shortcuts', body: `<table class="wt"><tbody>${KEYS.map(([k, v]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`, buttons: [{ label: 'Close', value: 'cancel', cls: 'solid' }] }); }
    function cycleCat(d) {
      const ks = ['all', ...Object.keys(fx.CAT)]; S.cat = ks[(ks.indexOf(S.cat) + d + ks.length) % ks.length];
      $('#fxcat').value = S.cat; save(); renderList(); App.toast(S.cat === 'all' ? 'All categories' : fx.CAT[S.cat]);
    }
    function setLevel(l) {
      S.lvl = l; save();
      view.querySelectorAll('.fx-lvl [data-lvl]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lvl === l)));
      renderList(); if (V.view === 'drill' && !DR.cur) renderDrill();
    }
    const focusSearch = () => { const q = $('#fxq'); q.focus(); q.select(); };
    function onKey(e) {
      if (document.querySelector('dialog[open]') || document.body.classList.contains('exam') || e.defaultPrevented) return;
      const t = e.target, k = e.key, typing = t.matches && t.matches('input,textarea,select,[contenteditable]');
      if ((e.ctrlKey || e.metaKey) && !e.altKey && k.toLowerCase() === 'k') { e.preventDefault(); focusSearch(); return; }
      if (typing) {
        if (k === 'Escape') { e.preventDefault(); if (t.id === 'fxq' && t.value) { t.value = ''; S.q = ''; save(); renderList(); } else t.blur(); }
        else if (t.id === 'fxq' && (k === 'Enter' || k === 'ArrowDown')) { const L = list(); if (L.length) { e.preventDefault(); select(k === 'ArrowDown' && L.some(f => f.id === S.sel) ? S.sel : L[0].id); const b = $('.fx-card.on .fx-open'); if (b) b.focus({ preventScroll: true }); } }
        else if (t.id === 'fxans' && k === 'Enter') { e.preventDefault(); drillCheck(false); }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === 'Enter' && V.view === 'drill' && DR.cur && DR.cur.done && !t.closest('button:not([data-dnext])')) { e.preventDefault(); drillNext(); return; }
      const inList = !!(t.closest && t.closest('#fxlist'));
      const kk = k.length === 1 && !e.shiftKey ? k.toLowerCase() : k;
      let hit = true;
      switch (kk) {
        case '/': focusSearch(); break;
        case '?': showKeys(); break;
        case 'j': step(1); break;
        case 'k': step(-1); break;
        case 'ArrowDown': if (inList) step(1); else hit = false; break;
        case 'ArrowUp': if (inList) step(-1); else hit = false; break;
        case ']': cycleCat(1); break;
        case '[': cycleCat(-1); break;
        case '1': case '2': case '3': case '4': case '5': { const L = fx.LEVELS[Number(k) - 1]; setLevel(L[0]); App.toast('Level: ' + L[1]); break; }
        case 'i': { if (V.view !== 'form') setView('form'); const x = $('#fxins input'); if (x) { x.focus(); x.select(); } break; }
        case 'a': App.toast(addBench(S.sel) ? `Added "${fx.byId[S.sel].n}" to the workbench` : 'Already in the workbench'); break;
        case 'c': copyBlock(); break;
        case 'C': if (e.shiftKey) copyBench(); else hit = false; break;
        case 'f': copyFormula(); break;
        case 'n': S.mode = S.mode === 'cell' ? 'name' : 'cell'; save(); if (V.view === 'form') renderDetail(); App.toast(S.mode === 'cell' ? 'Cell references' : 'Named ranges'); break;
        case 'w': setView('bench'); break;
        case 'r': setView('recon'); break;
        case 'd': setView('drill'); if (!DR.cur || DR.cur.done) drillNext(); break;
        case 'b': setTab('ba'); break;
        case 'e': setTab('xl'); break;
        case 'o': setTab('notes'); break;
        case 'Escape': if (S.q) { S.q = ''; $('#fxq').value = ''; save(); renderList(); App.toast('Search cleared'); } else if (V.view !== 'form') setView('form'); else hit = false; break;
        default: hit = false;
      }
      if (hit) e.preventDefault();
    }
    document.addEventListener('keydown', onKey);
    App.cleanup = () => { document.removeEventListener('keydown', onKey); stopTimer(); flush(); };

    // ---- events
    $('#fxq').addEventListener('input', e => { S.q = e.target.value; save(); renderList(); if (V.view === 'drill' && !DR.cur) renderDrill(); });
    $('#fxcat').addEventListener('change', e => { S.cat = e.target.value; save(); renderList(); if (V.view === 'drill' && !DR.cur) renderDrill(); });
    $('#fxlist').addEventListener('dragstart', e => { const c = e.target.closest('.fx-card'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'copy'; } });
    const benchTab = view.querySelector('.fx-modes [data-v="bench"]');
    benchTab.addEventListener('dragover', e => e.preventDefault());
    benchTab.addEventListener('drop', e => { e.preventDefault(); if (addBench(e.dataTransfer.getData('text/plain'))) App.toast('Added to the workbench'); });
    view.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.k && t.closest('#fxins')) { setVal(fx.byId[S.sel], t.dataset.k, t.value); updateCalc(); }
      else if (t.dataset.r) { S.recon[t.dataset.r] = t.value; save(); reconOut(); }
    });
    view.addEventListener('change', e => {
      const t = e.target;
      if (t.name === 'fxfin') { S.recon.fin = t.checked; save(); reconOut(); }
      else if (t.name === 'fxpool') { DR.pool = t.value; renderDrill(); }
    });
    view.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !view.contains(b)) return;
      const d = b.dataset;
      if (d.v) return setView(d.v);
      if (d.open) return select(d.open);
      if (d.add) { if (addBench(d.add)) App.toast(`Added "${fx.byId[d.add].n}" to the workbench`); return; }
      if (d.lvl) return setLevel(d.lvl);
      if (d.t) return setTab(d.t);
      if (d.m) { S.mode = d.m; save(); renderDetail(); return; }
      if (d.rm) { S.bench = S.bench.filter(x => x !== d.rm); save(); renderList(); badges(); renderBench(); return; }
      if (d.practise) return practise(d.practise);
      if ('reset' in d) { delete S.vals[S.sel]; save(); renderDetail(); App.toast('Back to the worked example'); return; }
      if ('cpb' in d) return copyBlock();
      if ('cpf' in d) return copyFormula();
      if ('copyall' in d) return copyBench();
      if ('clearb' in d) { S.bench = []; save(); renderList(); badges(); renderBench(); return; }
      if ('keys' in d) return showKeys();
      if ('dstart' in d || 'dnext' in d) return drillNext();
      if ('dcheck' in d) return drillCheck(false);
      if ('dgive' in d) return drillCheck(false, true);
      if ('dend' in d) return endDrill();
    });

    renderList(); badges(); setView(V.view); scrollToSel();
    if (params.mode === 'drill' && params.start) drillNext();
  };
})();
