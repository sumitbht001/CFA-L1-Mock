/* Question bank browser: filter by chapter, module, difficulty, status and text; edit or delete; remove the samples. */
(function () {
  'use strict';
  const { util, config, samples, parser } = window.CFA;
  const App = window.App, esc = util.esc, L3 = ['A', 'B', 'C'];
  const STATUS = { unseen: 'Unseen', right: 'Last right', wrong: 'Last wrong', guessed: 'Guessed', flagged: 'Flagged', reported: 'Reported' };
  const PAGE = 150;
  let filt = { chapter: '', module: '', diff: '', status: '', text: '' };

  App.views.bank = function (view) {
    const s = App.settings(), tree = s.tree, qs = App.data.questions, nSamples = qs.filter(q => q.source === 'sample').length;
    let shown = PAGE;
    view.innerHTML = `
      <div class="page-h"><h2>Question bank</h2><p>${qs.length} question${qs.length === 1 ? '' : 's'}. Every question is tagged to one module.</p>
        <div class="acts"><button class="btn solid" data-go="import">Import questions</button>${nSamples ? `<button class="btn ghost" data-rmsamples>Remove the ${nSamples} sample questions</button>` : '<button class="btn ghost" data-addsamples>Add the 12 sample questions</button>'}</div></div>
      <section class="sheet">
        <form class="filters" id="bf">
          <label>Chapter<select name="chapter"><option value="">All chapters</option>${tree.map(c => `<option value="${esc(c.code)}" ${filt.chapter === c.code ? 'selected' : ''}>${esc(c.code + ' ' + c.name)}</option>`).join('')}</select></label>
          <label>Module<select name="module">${App.moduleOptions(filt.module, { blank: 'All modules' })}</select></label>
          <label>Difficulty<select name="diff"><option value="">Any</option>${Object.entries(config.DIFFS).map(([k, v]) => `<option value="${k}" ${filt.diff === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label>Status<select name="status"><option value="">Any</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${filt.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label>Search<input type="search" name="text" value="${esc(filt.text)}" placeholder="Words in the stem, choices or explanation"></label>
          <button type="button" class="btn sm ghost" data-reset>Clear filters</button>
        </form>
        <div class="row"><p class="small mute" id="bcount"></p><button type="button" class="btn sm" data-share title="Saves the matching questions as a file a friend can open from Import. Your notes and progress stay here.">Share these questions…</button></div>
        <ul class="qlist" id="bl"></ul>
        <div class="acts"><button class="btn ghost" data-more hidden>Show more</button></div>
      </section>`;
    const form = view.querySelector('#bf'), list = view.querySelector('#bl');

    const matches = () => {
      const t = util.norm(filt.text), chMods = filt.chapter ? new Set((tree.find(c => c.code === filt.chapter) || { modules: [] }).modules.map(m => m.code)) : null;
      return App.data.questions.filter(q => (!chMods || chMods.has(q.module)) && (!filt.module || q.module === filt.module) && (!filt.diff || q.diff === filt.diff)
        && (!filt.status || App.status(q).includes(filt.status))
        && (!t || util.norm([q.q, q.A, q.B, q.C, q.why, q.los, q.note].join(' ')).includes(t)))
        .sort((a, b) => (a.module < b.module ? -1 : a.module > b.module ? 1 : (a.created || 0) - (b.created || 0)));
    };
    const draw = () => {
      const m = matches(), idx = config.moduleIndex(tree);
      view.querySelector('#bcount').textContent = `${m.length} match${m.length === 1 ? '' : 'es'}${m.length > shown ? `, showing ${shown}` : ''}.`;
      list.innerHTML = m.length ? m.slice(0, shown).map(q => {
        const st = App.status(q), st0 = App.data.stats.get(q.id), known = idx.has(q.module);
        return `<li><span class="code" title="${esc(known ? idx.get(q.module).name : 'Module not in your tree')}">${esc(q.module)}${known ? '' : ' ?'}</span>
          <div><div class="stemp">${esc(q.q)}</div><div class="chips"><span class="chip">${esc(config.DIFFS[q.diff] || q.diff)}</span>${st.map(x => `<span class="chip ${x === 'wrong' || x === 'reported' ? 'coral' : x === 'right' ? 'blue' : ''}">${esc(STATUS[x] || x)}</span>`).join('')}${st0 && st0.seen ? `<span class="chip">${st0.right}/${st0.seen} right</span>` : ''}${q.source === 'sample' ? '<span class="chip">sample</span>' : ''}${q.note ? '<span class="chip">note</span>' : ''}</div></div>
          <span class="acts"><button class="btn sm" data-edit="${esc(q.id)}">Edit</button><button class="btn sm ghost" data-del="${esc(q.id)}">Delete</button></span></li>`;
      }).join('') : '<li><p class="empty">No questions match these filters.</p></li>';
      view.querySelector('[data-more]').hidden = m.length <= shown;
    };
    form.addEventListener('input', () => {
      const f = Object.fromEntries(new FormData(form));
      if (f.chapter !== filt.chapter && f.module) { const c = config.chapterOf(tree, f.module); if (!c || c.code !== f.chapter) { f.module = ''; form.module.value = ''; } }
      filt = { chapter: f.chapter || '', module: f.module || '', diff: f.diff || '', status: f.status || '', text: f.text || '' }; shown = PAGE; draw();
    });
    form.addEventListener('submit', e => e.preventDefault());
    draw();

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
      if (b.dataset.edit) { if (await editQuestion(App.qById(b.dataset.edit))) draw(); }
      if (b.dataset.del) {
        const q = App.qById(b.dataset.del); if (!q) return;
        if (await App.confirm('Delete this question?', q.q.slice(0, 200), 'Delete', true)) { await App.deleteQuestions([q.id]); App.toast('Deleted'); draw(); }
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
        <label class="chk"><input type="checkbox" id="e_rep" ${q.reported ? 'checked' : ''}><span class="box">✓</span><span>Reported wrong key (kept out of mocks and drills)</span></label></div></div>`;
    const v = await App.dialog({
      title: 'Edit question', body, buttons: [{ label: 'Cancel', value: 'cancel', cls: 'ghost' }, { label: 'Save', value: 'ok', cls: 'solid' }],
      validate: (x, d) => { const miss = ['q', 'A', 'B', 'C', 'why'].filter(k => !d.querySelector('#e_' + k).value.trim()); return miss.length ? 'Fill in: ' + miss.map(k => k === 'q' ? 'question' : k === 'why' ? 'explanation' : 'choice ' + k).join(', ') : ''; },
      collect: (x, d) => {
        const g = id => d.querySelector('#e_' + id).value.trim(), wrong = {};
        L3.forEach(L => { const t = g('w' + L); if (t) wrong[L] = t; });
        const ans = g('ans'), mod = config.moduleIndex(App.settings().tree).get(g('module'));
        return Object.assign({}, q, { module: g('module'), topic: mod ? mod.topic : q.topic, diff: g('diff'), ans, los: g('los'), q: g('q'), A: g('A'), B: g('B'), C: g('C'), why: g('why'), wrong, keys: g('keys'), note: g('note'), flagged: d.querySelector('#e_flag').checked, reported: d.querySelector('#e_rep').checked, edited: Date.now() });
      }
    });
    if (!v) return false;
    if (v.wrong[v.ans]) delete v.wrong[v.ans];
    await App.putQuestions([v]);
    const on = v.topic !== q.topic ? await App.switchOnFor([v]) : [];
    App.toast(on.length ? `Saved. ${on[0]} is switched on.` : 'Saved');
    return true;
  }
  App.editQuestion = editQuestion;
})();
