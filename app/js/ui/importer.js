/* Import questions (paste JSON Lines, preview, confirm, save, back up) and "Ask Claude for more". Pasted text is only ever shown escaped. */
(function () {
  'use strict';
  const { util, config, parser, prompt, formulas: fx } = window.CFA;
  const App = window.App, esc = util.esc;
  const EXAMPLE = '{"topic":"QM","module":"1.1.4","los":"...","diff":"exam","q":"stem","A":"...","B":"...","C":"...","ans":"B","why":"full working","wrong":{"A":"...","C":"..."},"keys":"N=10 → I/Y=5 → PMT=50 → FV=1000 → CPT PV"}';
  let draft = '';

  App.views.import = function (view, params) {
    const s = App.settings(), want = params && params.module ? params.module : '';
    let preview = null, remap = {};
    view.innerHTML = `
      <div class="page-h"><h2>Import questions</h2><p>Paste JSON Lines (one question per line). Code fences, numbering, stray text and JSON arrays are fine. You see a preview before anything is saved.</p></div>
      <div class="cols">
        <section class="sheet">
          <label class="lbl" for="paste">Paste here</label>
          <textarea id="paste" class="code" spellcheck="false" placeholder='${esc(EXAMPLE)}'>${esc(draft)}</textarea>
          <div class="row"><label class="small" for="defMod">Module for lines without one</label><select id="defMod">${App.moduleOptions(want, { blank: 'None: such lines are errors' })}</select></div>
          <div class="acts"><button class="go" data-preview>Preview</button>${App.api ? '<button class="btn" data-openfile>Open a file…</button>' : ''}<button class="btn ghost" data-clear>Clear</button></div>
          <div id="pv"></div>
          <details><summary>Format</summary><p class="small">Required: <b>module</b>, <b>q</b>, <b>A</b>, <b>B</b>, <b>C</b>, <b>ans</b>, <b>why</b>. Optional: topic (default QM), los, diff (warm, exam or hard; default exam), wrong, keys, id, source. Module can be a code like 1.1.4 or a module name.</p><pre class="prompt">${esc(EXAMPLE)}</pre></details>
        </section>
        <section class="sheet">
          <h3>Ask Claude for more</h3>
          <p class="small">Builds a ready-to-paste prompt for a Claude chat with the exact format, the module, and the start of every question you already have in it so nothing repeats. Paste Claude's answer back on the left.</p>
          <div class="form">
            <label>Module<select id="akMod">${App.moduleOptions(want || (s.tree[0] && s.tree[0].modules[0] ? s.tree[0].modules[0].code : ''))}</select></label>
            <div class="row"><span class="small">How many</span>${App.ui.seg('akN', [['10', '10'], ['15', '15'], ['20', '20'], ['custom', 'Custom']], '10')}<input type="number" id="akCustom" min="1" max="60" value="25" aria-label="Custom count" hidden></div>
            <div class="row"><span class="small">Difficulty</span>${App.ui.seg('akD', [['warm', 'Warm-up'], ['exam', 'Exam level'], ['hard', 'Hard']], 'exam')}</div>
          </div>
          <p class="small mute" id="akInfo"></p>
          <div class="acts"><button class="btn solid" data-askcopy>Copy prompt</button></div>
          <pre class="prompt" id="akOut"></pre>
        </section>
      </div>`;
    const $ = sel => view.querySelector(sel), ta = $('#paste');

    // ---- Ask Claude
    const buildAsk = () => {
      const mod = $('#akMod').value, n = App.ui.val(view, 'akN');
      $('#akCustom').hidden = n !== 'custom';
      const count = n === 'custom' ? Math.max(1, Math.min(60, parseInt($('#akCustom').value, 10) || 10)) : Number(n);
      const existing = App.data.questions.filter(q => q.module === mod).map(q => q.q);
      $('#akInfo').textContent = `${existing.length} question${existing.length === 1 ? '' : 's'} in ${mod} now; your target is ${s.bankTarget}.`;
      const text = prompt.askForMore({ tree: s.tree, module: mod, count, diff: App.ui.val(view, 'akD'), existing, formulas: fx.linksFor({ module: mod }).map(id => ({ id, n: fx.byId[id].n })) });
      $('#akOut').textContent = text;
      return text;
    };
    view.addEventListener('change', e => { if (e.target.closest('#akMod, [name=akN], [name=akD]')) buildAsk(); });
    $('#akCustom').addEventListener('input', buildAsk);
    buildAsk();

    // ---- Preview
    const run = () => {
      draft = ta.value;
      preview = parser.parseImport(ta.value, { tree: s.tree, bank: App.data.questions.map(q => ({ id: q.id, q: q.q })), defaultModule: $('#defMod').value, remap, now: Date.now() });
      showPreview();
    };
    const showPreview = () => {
      const p = preview, pv = $('#pv');
      if (!p.found && !p.errors.length) { pv.innerHTML = '<p class="note warn">No questions found in the pasted text.</p>'; return; }
      const chips = `<div class="sum"><span class="chip solid">${p.valid.length} ready to save</span>${p.duplicates.length ? `<span class="chip">${p.duplicates.length} duplicate${p.duplicates.length === 1 ? '' : 's'}</span>` : ''}${p.errors.length ? `<span class="chip coral">${p.errors.length} error${p.errors.length === 1 ? '' : 's'}</span>` : ''}${p.unknown.length ? `<span class="chip coral">${p.unknown.length} unknown module${p.unknown.length === 1 ? '' : 's'}</span>` : ''}</div>`;
      const unknown = p.unknown.length ? `<h3>Unknown modules</h3><p class="small">Pick where these lines belong, then preview again.</p><ul class="plist" data-list="unknown">${p.unknown.map((u, k) => `<li><span class="ln">“${esc(u.raw)}”</span><span class="st">line${u.lines.length === 1 ? '' : 's'} ${esc(u.lines.join(', '))}</span><select data-remap="${k}" aria-label="Module for ${esc(u.raw)}">${App.moduleOptions(u.suggestion ? u.suggestion.code : '', { blank: 'Skip these lines' })}</select>${u.suggestion ? `<span class="small mute">closest: ${esc(App.moduleLabel(u.suggestion.code))}</span>` : ''}</li>`).join('')}</ul><div class="acts"><button class="btn sm" data-applyremap>Apply and preview again</button></div>` : '';
      const errors = p.errors.length ? `<h3>Errors (not imported)</h3><ul class="plist" data-list="errors">${p.errors.map(e => `<li><span class="ln">line ${e.line}</span><span>${esc(e.reason)}</span></li>`).join('')}</ul>` : '';
      const dups = p.duplicates.length ? `<h3>Duplicates (skipped)</h3><ul class="plist" data-list="duplicates">${p.duplicates.map(d => `<li><span class="ln">line ${d.line}</span><span class="st">${esc(d.stem.slice(0, 140))}</span><span class="small mute">${esc(d.where)}</span></li>`).join('')}</ul>` : '';
      const valid = p.valid.length ? `<h3>Ready to save</h3><ul class="plist" data-list="valid">${p.valid.map(q => `<li><span class="ln">line ${q._line}</span><span class="chip">${esc(q.module)}</span><span class="chip">${esc(q.diff)}</span><span class="st">${esc(q.q.slice(0, 140))}</span><span class="small">key ${esc(q.ans)}</span></li>`).join('')}</ul>` : '';
      pv.innerHTML = `${chips}${errors}${unknown}${dups}${valid}<div class="acts"><button class="go" data-save ${p.valid.length ? '' : 'disabled'}>Save ${p.valid.length} question${p.valid.length === 1 ? '' : 's'}</button></div>`;
    };

    view.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-preview')) run();
      if (b.hasAttribute('data-openfile')) {
        const r = await App.api.openTextFile();
        if (r && r.ok) { ta.value = r.text; draft = r.text; remap = {}; run(); App.toast(`Opened ${r.name}. Check the preview, then save.`); }
        else if (r && r.error) App.toast(r.error, true);
      }
      if (b.hasAttribute('data-clear')) { ta.value = ''; draft = ''; remap = {}; $('#pv').innerHTML = ''; }
      if (b.hasAttribute('data-applyremap')) {
        view.querySelectorAll('[data-remap]').forEach(sel => { const u = preview.unknown[Number(sel.dataset.remap)]; remap[u.raw] = sel.value || '__skip__'; });
        run();
      }
      if (b.hasAttribute('data-askcopy')) App.copy(buildAsk(), 'Prompt copied. Paste it into a Claude chat.');
      if (b.hasAttribute('data-save')) {
        const list = preview.valid.map(q => { const c = Object.assign({}, q); delete c._line; return c; });
        b.disabled = true;
        await App.putQuestions(list);
        let note = '';
        try { const r = await App.backupNow('import'); note = r && r.ok ? ' Backup written.' : ' Backup could not be written.'; } catch (err) { note = ' Backup could not be written.'; }
        App.toast(`Saved ${list.length} question${list.length === 1 ? '' : 's'}.${note}`, note.includes('not'));
        draft = ''; ta.value = ''; remap = {}; preview = null;
        const mods = [...new Set(list.map(q => q.module))];
        $('#pv').innerHTML = `<p class="note">Saved ${list.length} into ${mods.map(esc).join(', ')}.${esc(note)}</p><div class="acts"><button class="btn sm" data-drillnew="${esc(mods.join(','))}">Drill them now</button><button class="btn sm ghost" data-gobank>Open the bank</button></div>`;
        buildAsk();
      }
      if (b.dataset.drillnew) App.startDrill({ scope: { type: 'modules', modules: b.dataset.drillnew.split(',') }, diff: 'any', count: 10, order: 'unseen', timer: App.settings().timer.drillTimer, reveal: App.settings().timer.reveal });
      if (b.hasAttribute('data-gobank')) App.go('bank');
    });
    ta.addEventListener('input', () => { draft = ta.value; });
  };
})();
