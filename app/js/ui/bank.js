/* Question bank browser: filter by chapter, module, difficulty, status and text; question checks; edit or delete; remove the samples. */
(function () {
  'use strict';
  const { util, config, samples, parser, prompt, quality } = window.CFA;
  const App = window.App, esc = util.esc, L3 = ['A', 'B', 'C'];
  const STATUS = { unseen: 'Unseen', right: 'Last right', wrong: 'Last wrong', guessed: 'Guessed', flagged: 'Flagged', reported: 'Reported' };
  const PAGE = 150;
  let filt = { chapter: '', module: '', diff: '', status: '', text: '' };

  App.views.bank = function (view, params) {
    if (params && params.status) filt = { chapter: '', module: '', diff: '', status: params.status, text: '' };
    const s = App.settings(), tree = s.tree, qs = App.data.questions, nSamples = qs.filter(q => q.source === 'sample').length;
    let shown = PAGE, checks = null;     // checks: filled in just after the page is on screen
    const many = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`, opt = ([k, v]) => `<option value="${k}" ${filt.status === k ? 'selected' : ''}>${v}</option>`;
    view.innerHTML = `
      <div class="page-h"><h2>Question bank</h2><p>${qs.length} question${qs.length === 1 ? '' : 's'}. Every question is tagged to one module.</p>
        <div class="acts"><button class="btn solid" data-go="import">Import questions</button>${nSamples ? `<button class="btn ghost" data-rmsamples>Remove the ${nSamples} sample questions</button>` : '<button class="btn ghost" data-addsamples>Add the 12 sample questions</button>'}</div></div>
      ${qs.length ? '<section class="sheet qcheck" id="qc"><h3>Question checks</h3><p class="small mute">Reading your questions…</p></section>' : ''}
      <section class="sheet">
        <form class="filters" id="bf">
          <label>Subject<select name="chapter"><option value="">All subjects</option>${App.subjectOptions(filt.chapter)}</select></label>
          <label>Module<select name="module">${App.moduleOptions(filt.module, { blank: 'All modules' })}</select></label>
          <label>Difficulty<select name="diff"><option value="">Any</option>${Object.entries(config.DIFFS).map(([k, v]) => `<option value="${k}" ${filt.diff === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label>Status<select name="status"><option value="">Any</option>${Object.entries(STATUS).map(opt).join('')}<optgroup label="Question checks">${[['look', 'Needs a look'], ...Object.entries(quality.KINDS).map(([k, v]) => ['look:' + k, v]), ['checked', 'Checked by me']].map(opt).join('')}</optgroup></select></label>
          <label>Search<input type="search" name="text" value="${esc(filt.text)}" placeholder="Words in the stem, choices or explanation"></label>
          <button type="button" class="btn sm ghost" data-reset>Clear filters</button>
        </form>
        <div class="row"><p class="small mute" id="bcount"></p><button type="button" class="btn sm" data-share title="Saves the matching questions as a file a friend can open from Import. Your notes and progress stay here.">Share these questions…</button></div>
        <ul class="qlist" id="bl"></ul>
        <div class="acts"><button class="btn ghost" data-more hidden>Show more</button></div>
      </section>`;
    const form = view.querySelector('#bf'), list = view.querySelector('#bl');
    const order = new Map(config.subjects(s).flatMap(t => t.modules).map((m, i) => [m.code, i]));

    const remarks = q => checks ? checks.byId.get(q.id) || [] : [];
    const hasStatus = (q, st) => st === 'checked' ? quality.isChecked(q) : st === 'look' ? remarks(q).length > 0 : st.startsWith('look:') ? remarks(q).some(r => r.kind === st.slice(5)) : App.status(q).includes(st);
    const drawChecks = () => {
      const el = view.querySelector('#qc'); if (!el || !checks) return;
      const c = checks, found = Object.keys(quality.KINDS).filter(k => c.counts[k]);
      el.innerHTML = `<div class="sh"><h3>Question checks</h3><span class="small mute">${c.checked ? many(c.checked, 'question') + ' checked by you' : ''}</span></div>
        <p>${c.look ? `<b>${many(c.look, 'question')} of ${c.n.toLocaleString('en-US')} need${c.look === 1 ? 's' : ''} a look.</b> Open a group, read each one, then fix it or press Looks fine.` : `Nothing stands out in your ${many(c.n, 'question')}.`}</p>
        ${found.length ? `<div class="qkinds">${found.map(k => `<button type="button" class="btn sm" data-look="${k}" aria-pressed="${filt.status === 'look:' + k}">${esc(quality.KINDS[k])} <b class="num">${c.counts[k].toLocaleString('en-US')}</b></button>`).join('')}</div>` : ''}
        ${c.notes.map(t => `<p class="small">${esc(t)}</p>`).join('')}
        <p class="note">This finds contradictions and gaps inside a question. It cannot tell whether the finance is right or whether a question is at exam level: compare with the curriculum or an official mock for that.</p>`;
    };
    const recheck = () => { checks = App.quality(); drawChecks(); draw(); };

    const matches = () => {
      const t = util.norm(filt.text), chMods = filt.chapter ? App.subjectModules(filt.chapter) : null;
      return App.data.questions.filter(q => (!chMods || chMods.has(q.module)) && (!filt.module || q.module === filt.module) && (!filt.diff || q.diff === filt.diff)
        && (!filt.status || hasStatus(q, filt.status))
        && (!t || util.norm([q.q, q.A, q.B, q.C, q.why, q.los, q.note].join(' ')).includes(t)))
        .sort((a, b) => (order.get(a.module) ?? 1e4) - (order.get(b.module) ?? 1e4) || (a.created || 0) - (b.created || 0));
    };
    const draw = () => {
      const m = matches(), idx = config.moduleIndex(tree);
      view.querySelector('#bcount').textContent = `${m.length} match${m.length === 1 ? '' : 'es'}${m.length > shown ? `, showing ${shown}` : ''}.`;
      list.innerHTML = m.length ? m.slice(0, shown).map(q => {
        const st = App.status(q), st0 = App.data.stats.get(q.id), known = idx.has(q.module), rem = remarks(q);
        return `<li><span class="code" title="${esc(known ? idx.get(q.module).name : 'Module not in your tree')}">${esc(q.module)}${known ? '' : ' ?'}</span>
          <div><div class="stemp">${esc(q.q)}</div><div class="chips"><span class="chip">${esc(config.DIFFS[q.diff] || q.diff)}</span>${st.map(x => `<span class="chip ${x === 'wrong' || x === 'reported' ? 'coral' : x === 'right' ? 'blue' : ''}">${esc(STATUS[x] || x)}</span>`).join('')}${st0 && st0.seen ? `<span class="chip">${st0.right}/${st0.seen} right</span>` : ''}${q.source === 'sample' ? '<span class="chip">sample</span>' : ''}${q.note ? '<span class="chip">note</span>' : ''}${quality.isChecked(q) ? '<span class="chip">checked by you</span>' : ''}</div>${rem.length ? `<ul class="qrem">${rem.map(r => `<li class="${r.kind}">${esc(r.text)}</li>`).join('')}</ul><div class="qfix"><button class="btn sm" data-fine="${esc(q.id)}">Looks fine</button><button class="btn sm ghost" data-ask="${esc(q.id)}">Copy for Claude</button><button class="btn sm ghost" data-badkey="${esc(q.id)}">Report wrong key</button></div>` : ''}</div>
          <span class="acts"><button class="btn sm" data-edit="${esc(q.id)}">Edit</button><button class="btn sm ghost" data-del="${esc(q.id)}">Delete</button></span></li>`;
      }).join('') : `<li><p class="empty">${filt.status.startsWith('look') && !checks ? 'Reading your questions…' : 'No questions match these filters.'}</p></li>`;
      view.querySelector('[data-more]').hidden = m.length <= shown;
    };
    form.addEventListener('input', () => {
      const f = Object.fromEntries(new FormData(form));
      if (f.chapter !== filt.chapter && f.module && f.chapter && !App.subjectModules(f.chapter).has(f.module)) { f.module = ''; form.module.value = ''; }
      filt = { chapter: f.chapter || '', module: f.module || '', diff: f.diff || '', status: f.status || '', text: f.text || '' }; shown = PAGE; draw(); drawChecks();
    });
    form.addEventListener('submit', e => e.preventDefault());
    draw();
    if (qs.length) setTimeout(() => { if (view.isConnected) recheck(); }, 60);

    view.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.go) App.go(b.dataset.go);
      if (b.hasAttribute('data-share')) {
        const m = matches(); if (!m.length) return App.toast('No questions match these filters.', true);
        const text = parser.packText(m), name = `cfa-l1-mock-questions-${m.length}-${util.dayKey()}.jsonl`;
        if (!App.api) return App.copy(text, `${m.length} questions copied as JSON Lines`);
        const r = await App.api.saveTextFile(text, name);
        if (r && r.ok) App.toast(`Saved ${m.length} question${m.length === 1 ? '' : 's'}. Send the file to a friend: they open it from Import → Open a file.`);
        else if (r && r.error) App.toast(r.error, true);
        return;
      }
      if (b.hasAttribute('data-reset')) { filt = { chapter: '', module: '', diff: '', status: '', text: '' }; App.go('bank'); }
      if (b.hasAttribute('data-more')) { shown += PAGE; draw(); }
      if (b.dataset.look) { const v = 'look:' + b.dataset.look; filt = { chapter: '', module: '', diff: '', status: filt.status === v ? '' : v, text: '' }; form.reset(); for (const k of Object.keys(filt)) form[k].value = filt[k]; shown = PAGE; drawChecks(); draw(); }
      if (b.dataset.fine) { const q = App.qById(b.dataset.fine); if (q) { q.checked = quality.stamp(q); await App.putQuestions([q]); App.toast('Marked as checked. It counts until you change the question.'); recheck(); } }
      if (b.dataset.badkey) { const q = App.qById(b.dataset.badkey); if (q) { q.reported = true; await App.putQuestions([q]); App.toast('Reported. It stays out of mocks and drills until you clear it under Edit.'); recheck(); } }
      if (b.dataset.ask) { const q = App.qById(b.dataset.ask); if (q) App.copy(prompt.forClaude(q), 'Copied. Paste it into a Claude chat to double-check the key.'); }
      if (b.dataset.edit) { if (await editQuestion(App.qById(b.dataset.edit))) recheck(); }
      if (b.dataset.del) {
        const q = App.qById(b.dataset.del); if (!q) return;
        if (await App.confirm('Delete this question?', q.q.slice(0, 200), 'Delete', true)) { await App.deleteQuestions([q.id]); App.toast('Deleted'); recheck(); }
      }
      if (b.hasAttribute('data-rmsamples')) {
        const ids = App.data.questions.filter(q => q.source === 'sample').map(q => q.id);
        if (await App.confirm('Remove the sample questions?', `This deletes the ${ids.length} sample questions from your bank. Your own questions stay.`, 'Remove samples', true)) { await App.deleteQuestions(ids); App.toast('Samples removed'); App.go('bank'); }
      }
      if (b.hasAttribute('data-addsamples')) {
        const have = new Set(App.data.questions.map(q => q.id)); const add = samples.list(Date.now()).filter(q => !have.has(q.id));
        await App.putQuestions(add); App.toast(`${add.length} sample questions added`); App.go('bank');
      }
    });
  };

  /** Edit dialog. The id stays the same so the question's history is kept. */
  async function editQuestion(q) {
    if (!q) return false;
    const w = q.wrong || {};
    const body = `<div class="form">
      <div class="two"><label>Module<select id="e_module">${App.moduleOptions(q.module)}</select></label>
        <label>Difficulty<select id="e_diff">${Object.entries(config.DIFFS).map(([k, v]) => `<option value="${k}" ${q.diff === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Correct answer<select id="e_ans">${L3.map(L => `<option ${q.ans === L ? 'selected' : ''}>${L}</option>`).join('')}</select></label></div>
      <label>Learning outcome<input type="text" id="e_los" value="${esc(q.los || '')}"></label>
      <label>Question<textarea id="e_q" rows="4">${esc(q.q)}</textarea></label>
      ${L3.map(L => `<label>Choice ${L}<input type="text" id="e_${L}" value="${esc(q[L])}"></label>`).join('')}
      <label>Explanation (full working)<textarea id="e_why" rows="4">${esc(q.why)}</textarea></label>
      ${L3.map(L => `<label>Why not ${L} (leave blank for the correct one)<input type="text" id="e_w${L}" value="${esc(w[L] || '')}"></label>`).join('')}
      <label>BA II Plus keystrokes (steps separated by →)<input type="text" id="e_keys" value="${esc(q.keys || '')}"></label>
      <label>My note<textarea id="e_note" rows="2">${esc(q.note || '')}</textarea></label>
      <div class="row"><label class="chk"><input type="checkbox" id="e_flag" ${q.flagged ? 'checked' : ''}><span class="box">✓</span><span>Flagged</span></label>
        <label class="chk"><input type="checkbox" id="e_rep" ${q.reported ? 'checked' : ''}><span class="box">✓</span><span>Reported wrong key (kept out of mocks and drills)</span></label>
        <label class="chk"><input type="checkbox" id="e_chk" ${quality.isChecked(q) ? 'checked' : ''}><span class="box">✓</span><span>Checked by me</span></label></div></div>`;
    const v = await App.dialog({
      // Another text or key needs another look: the tick goes, and can be set again.
      onOpen: d => d.addEventListener('input', e => { if (['e_q', 'e_A', 'e_B', 'e_C', 'e_ans', 'e_why'].includes(e.target.id)) d.querySelector('#e_chk').checked = false; }),
      title: 'Edit question', body, buttons: [{ label: 'Cancel', value: 'cancel', cls: 'ghost' }, { label: 'Save', value: 'ok', cls: 'solid' }],
      validate: (x, d) => { const miss = ['q', 'A', 'B', 'C', 'why'].filter(k => !d.querySelector('#e_' + k).value.trim()); return miss.length ? 'Fill in: ' + miss.map(k => k === 'q' ? 'question' : k === 'why' ? 'explanation' : 'choice ' + k).join(', ') : ''; },
      collect: (x, d) => {
        const g = id => d.querySelector('#e_' + id).value.trim(), wrong = {};
        L3.forEach(L => { const t = g('w' + L); if (t) wrong[L] = t; });
        const ans = g('ans'), mod = config.moduleIndex(App.settings().tree).get(g('module'));
        return Object.assign({}, q, { module: g('module'), topic: mod ? mod.topic : q.topic, diff: g('diff'), ans, los: g('los'), q: g('q'), A: g('A'), B: g('B'), C: g('C'), why: g('why'), wrong, keys: g('keys'), note: g('note'), flagged: d.querySelector('#e_flag').checked, reported: d.querySelector('#e_rep').checked, checked: d.querySelector('#e_chk').checked, edited: Date.now() });
      }
    });
    if (!v) return false;
    if (v.denied && v.ans !== q.ans) { if (!v.wrong[q.ans]) v.wrong[q.ans] = v.denied; delete v.denied; }      // the pack's own note fits again once the key is corrected
    if (v.wrong[v.ans]) delete v.wrong[v.ans];
    if (v.checked) v.checked = quality.stamp(v); else delete v.checked;
    await App.putQuestions([v]);
    const on = v.topic !== q.topic ? await App.switchOnFor([v]) : [];
    App.toast(on.length ? `Saved. ${on[0]} is switched on.` : 'Saved');
    return true;
  }
  App.editQuestion = editQuestion;
})();
