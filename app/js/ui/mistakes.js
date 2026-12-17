/* Mistake log: every question ever missed (newest miss first), tagged by why it was missed, with the mix of
   reasons, filters and a drill made of the filtered misses. Tags live on the attempt's item, so they also show
   on the results page. */
(function () {
  'use strict';
  const { util, config, scoring, formulas: fx } = window.CFA;
  const App = window.App, esc = util.esc;
  const PAGE = 100;
  // Filters stay put while you move around the app.
  const F = { why: 'all', chapter: 'all', status: 'open', period: 28, shown: PAGE, count: '20' };

  const ADVICE = {
    concept: 'Most of your tagged misses are <b>Concept</b>. Go back to the reading or the video for those modules before drilling more of them.',
    calc: 'Most of your tagged misses are <b>Calc</b>. Slow down on the keystrokes: clear the worksheet first, check signs on PV and PMT, and write the setup before you press CPT. Each Calc miss below shows the formulas behind it: open one for its keystrokes, or speed-drill them all from here.',
    misread: 'Most of your tagged misses are <b>Misread</b>. Read the last line of the question first, and watch for EXCEPT, NOT, LEAST and "most likely".',
    rushed: 'Most of your tagged misses are <b>Rushed</b>. Aim for 90 seconds a question; when one runs long, pick your best guess, flag it and move on.',
    careless: 'Most of your tagged misses are <b>Careless</b>. Before you move on, check that the bubble you filled matches the answer you worked out.'
  };

  App.views.mistakes = function (view) {
    const s = App.settings();
    const label = code => { const w = config.WHY.find(x => x.code === code); return w ? w.label : code; };

    const allRows = () => scoring.missLog(App.data.attempts, App.data.stats);
    const filtered = rows => rows.filter(r => {
      if (F.status === 'open' && r.fixed) return false;
      if (F.why === 'untagged' ? r.why : F.why !== 'all' && r.why !== F.why) return false;
      if (F.chapter !== 'all' && scoring.chapterFor(s.tree, r.q.module).code !== F.chapter) return false;
      return true;
    });

    function mixHTML() {
      const mix = scoring.mistakeMix(App.data.attempts, F.period);
      if (!mix.total) return `<p class="small mute">No misses ${F.period ? 'in the last 4 weeks' : 'yet'}.</p>`;
      const max = Math.max(1, ...Object.values(mix.counts));
      const rows = config.WHY.map(w => `<div class="mix"><span class="nm" title="${esc(w.hint)}">${esc(w.label)}</span><span class="track"><span class="fill" data-w="${mix.counts[w.code] / max * 100}"></span></span><span class="v num">${mix.counts[w.code]}</span></div>`).join('');
      const top = mix.tagged >= 5 ? config.WHY.map(w => w.code).sort((a, b) => mix.counts[b] - mix.counts[a])[0] : null;
      return `${rows}<p class="small">${mix.tagged} of ${mix.total} misses tagged${mix.untagged ? `, ${mix.untagged} still to tag` : ''}.</p>${top ? `<p class="note">${ADVICE[top]}</p>` : mix.total ? '<p class="small mute">Tag five or more misses and a tip for your biggest pattern shows here.</p>' : ''}`;
    }

    function rowHTML(r, k) {
      const inBank = !!App.qById(r.qid), day = new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
      const tags = Object.entries(r.tags).filter(([code]) => code !== r.why).map(([code, n]) => `${label(code)}${n > 1 ? ' ×' + n : ''}`);
      return `<li class="mrow" id="m${k}">
        <div class="mm"><span class="chip">${esc(r.q.module)}</span>${r.misses > 1 ? `<span class="chip coral">missed ${r.misses}×</span>` : ''}${r.fixed ? '<span class="chip blue">right since</span>' : ''}${r.ans ? '' : '<span class="chip">left blank</span>'}${inBank ? '' : '<span class="chip soon">no longer in your bank</span>'}<span class="small mute">${esc(day)}</span></div>
        <p class="st">${esc(r.q.q.length > 220 ? r.q.q.slice(0, 220) + '…' : r.q.q)}</p>
        <div class="why"><span class="lbl">Why?</span>${config.WHY.map(w => `<button type="button" data-why="${w.code}" data-k="${k}" aria-pressed="${r.why === w.code}" title="${esc(w.hint)}">${esc(w.label)}</button>`).join('')}${tags.length ? `<span class="small mute">earlier: ${esc(tags.join(', '))}</span>` : ''}</div>
        ${r.why === 'calc' && App.formulaChips ? App.formulaChips(r.q, 'Formulas behind it') : ''}
        <div class="acts"><button type="button" class="btn sm ghost" data-open="${k}">See the solution</button></div></li>`;
    }

    let rows = [], list = [], fxIds = [];
    function render() {
      rows = allRows(); list = filtered(rows);
      const live = list.filter(r => { const q = App.qById(r.qid); return q && !q.reported; });
      fxIds = [...new Set(list.flatMap(r => fx.linksFor(r.q)))];
      const chapters = s.tree.map(c => `<option value="${esc(c.code)}" ${F.chapter === c.code ? 'selected' : ''}>${esc(c.code + ' ' + c.name)}</option>`).join('');
      const whyOpts = [['all', 'Any reason'], ['untagged', 'Not tagged yet']].concat(config.WHY.map(w => [w.code, w.label]));
      view.innerHTML = `
        <div class="page-h"><h2>Mistake log</h2><p>Every question you have missed, newest first. Say why you missed each one, and your patterns show up: the fix for a Concept miss is different from the fix for a Calc slip.</p></div>
        <div class="cols">
          <section class="sheet"><h3>Why I miss</h3><div class="row">${App.ui.seg('mper', [['28', 'Last 4 weeks'], ['0', 'All time']], String(F.period))}</div><div id="mix">${mixHTML()}</div></section>
          <section class="sheet"><h3>Drill these mistakes</h3>
            <p class="small">${live.length} question${live.length === 1 ? '' : 's'} match the filters below${list.length > live.length ? ` (${list.length - live.length} not in your bank or reported)` : ''}. They come back mixed up, with worked solutions after each one.</p>
            <div class="row">${App.ui.seg('mcount', [['10', '10'], ['20', '20'], ['all', 'All']], F.count)}</div>
            <div class="acts"><button class="go" data-drillmiss ${live.length ? '' : 'disabled'}>Start the drill</button>${fxIds.length ? `<button class="btn" data-fxdrill title="Speed-drill the formulas these questions use">Speed-drill their ${fxIds.length} formula${fxIds.length === 1 ? '' : 's'}</button>` : ''}</div></section>
        </div>
        <section class="sheet">
          <div class="filters">
            <label>Reason <select id="fwhy">${whyOpts.map(([v, l]) => `<option value="${esc(v)}" ${F.why === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
            <label>Chapter <select id="fch"><option value="all">All chapters</option>${chapters}</select></label>
            ${App.ui.seg('fst', [['open', 'Still to fix'], ['all', 'Include ones I got right since']], F.status)}
          </div>
          ${rows.length ? (list.length ? `<ul class="mlist">${list.slice(0, F.shown).map(rowHTML).join('')}</ul>${list.length > F.shown ? `<div class="acts"><button class="btn" data-more>Show ${Math.min(PAGE, list.length - F.shown)} more (${list.length - F.shown} left)</button></div>` : ''}`
            : '<p class="empty">Nothing matches these filters.</p>')
            : '<p class="empty">No misses yet. Questions you miss in drills and mocks land here, ready to tag.</p>'}
        </section>`;
      App.applyWidths(view);
    }

    async function tag(k, why) {
      const r = list[k]; if (!r) return;
      await App.tagMiss(r.attemptId, r.idx, why);
      const keepY = window.scrollY; render(); window.scrollTo(0, keepY);
    }
    function drill() {
      const live = list.map(r => App.qById(r.qid)).filter(q => q && !q.reported);
      const n = F.count === 'all' ? live.length : Math.min(live.length, Number(F.count));
      if (!n) return;
      const qs = util.shuffle(live).slice(0, n);
      const what = F.why === 'all' ? 'mixed reasons' : F.why === 'untagged' ? 'not tagged yet' : label(F.why);
      App.newSession({ kind: 'mistakes', title: `Mistake drill · ${what} · ${n}`, view: 'booklet', reveal: 'each', timed: false, parts: [{ from: 0, to: n, totalMs: null }], questions: qs, config: { from: 'mistakes', why: F.why, chapter: F.chapter } });
    }

    render();
    view.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'fwhy') { F.why = t.value; F.shown = PAGE; render(); }
      else if (t.id === 'fch') { F.chapter = t.value; F.shown = PAGE; render(); }
      else if (t.name === 'fst') { F.status = t.value; F.shown = PAGE; render(); }
      else if (t.name === 'mper') { F.period = Number(t.value); const m = view.querySelector('#mix'); m.innerHTML = mixHTML(); App.applyWidths(m); }
      else if (t.name === 'mcount') F.count = t.value;
    });
    view.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.why) return tag(Number(b.dataset.k), b.dataset.why);
      if (b.dataset.open) { const r = list[Number(b.dataset.open)]; if (r) App.go('results', { id: r.attemptId, jump: r.idx }); return; }
      if (b.hasAttribute('data-more')) { F.shown += PAGE; const y = window.scrollY; render(); window.scrollTo(0, y); return; }
      if (b.hasAttribute('data-drillmiss')) drill();
      if (b.hasAttribute('data-fxdrill')) { const what = F.why === 'all' ? '' : F.why === 'untagged' ? ' (untagged)' : ` (${label(F.why)})`; App.go('formulas', { mode: 'drill', ids: fxIds, label: 'Formulas from your mistakes' + what }); }
    });
  };
})();
