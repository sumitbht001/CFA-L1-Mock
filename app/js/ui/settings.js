/* Settings: exam date, studied-up-to, goals, timer defaults, theme, reminder, topics and weights, module tree editor, backups and resets. */
(function () {
  'use strict';
  const { util, config, db, backup } = window.CFA;
  const App = window.App, esc = util.esc;

  App.views.settings = function (view) {
    const s = App.settings(), api = App.api, info = App.info || {};
    const topicsWithTree = s.topics.filter(t => t.active && s.tree.some(c => c.topic === t.code));
    const studiedSel = t => `<label>${esc(t.name)}${topicsWithTree.length > 1 ? '' : ' studied up to'}<select data-studied="${esc(t.code)}"><option value="">Everything</option>${config.chapters(s.tree, t.code).map(c => `<optgroup label="${esc(c.code + ' ' + c.name)}">${c.modules.map(m => `<option value="${esc(m.code)}" ${s.studied[t.code] === m.code ? 'selected' : ''}>${esc(m.code + ' ' + m.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
    view.innerHTML = `
      <div class="page-h"><h2>Settings</h2><p>Changes save as you make them. The topic table and module tree have their own Save buttons.</p></div>
      <div class="cols">
        <section class="sheet"><h3>Exam and study</h3><div class="form">
          <div class="two"><label>Exam date<input type="date" id="examDate" value="${esc(s.examDate)}"></label>
            <label>Daily goal (questions)<input type="number" id="dailyGoal" min="1" max="500" value="${s.dailyGoal}"></label>
            <label>Bank target per module<input type="number" id="bankTarget" min="1" max="500" value="${s.bankTarget}"></label></div>
          ${topicsWithTree.length > 1 ? `<h3>Studied up to</h3><div class="studied-to">${topicsWithTree.map(studiedSel).join('')}</div>` : topicsWithTree.map(studiedSel).join('')}
          <p class="note">Mocks and weakest-first drills only use modules up to ${topicsWithTree.length > 1 ? 'these markers' : 'this marker'}. Later modules show as locked on the dashboard, not as weak.</p></div></section>
        <section class="sheet"><h3>Timer, answers and look</h3><div class="form">
          <div class="row">${App.ui.chk('drillTimer', '1', `Drills start with the timer on (${config.PACE_SEC} s a question)`, s.timer.drillTimer)}</div>
          <div class="row"><span class="small">Drills show answers</span>${App.ui.seg('reveal', [['each', 'as I go'], ['end', 'at the end']], s.timer.reveal)}</div>
          <div class="row">${App.ui.chk('hideMock', '1', 'Mocks start with the timer hidden', s.timer.hideMockTimer)}</div>
          <div class="row"><span class="small">Theme</span>${App.ui.seg('theme', [['auto', 'Match Windows'], ['light', 'Light'], ['dark', 'Dark']], s.theme)}</div>
          <div class="row"><span class="small">Colour</span>${App.ui.seg('accent', config.ACCENTS, s.accent)}</div>
          <p class="note">In Blue, right answers are green and wrong ones red. In Coral they stay blue and coral. Exam day always looks the same.</p>
          <h3>Daily reminder</h3>
          <div class="row">${App.ui.chk('remOn', '1', 'Show a Windows notification with the number of questions due', s.reminder.on)}<input type="time" id="remTime" value="${esc(s.reminder.time)}" aria-label="Reminder time"></div>
          <div class="row">${App.ui.chk('login', '1', 'Open CFA L1 Mock minimised when I sign in to Windows', !!s.openAtLogin, api ? '' : 'disabled')}</div>
          <p class="note">The reminder fires while the app is open (minimised is fine). Opening it at sign-in keeps the reminder working without you starting it.</p></div></section>
      </div>
      <div class="cols">
        <section class="sheet"><h3>Backups</h3>
          <p class="small">Automatic backups after every import and once a day, keeping the last 30, in <b id="bdir">${esc(info.backupDir || 'Documents\\CFA L1 Mock\\backups')}</b>.</p>
          <div class="acts"><button class="btn solid" data-backup ${api ? '' : 'disabled'}>Back up now</button><button class="btn" data-openfolder ${api ? '' : 'disabled'}>Open backups folder</button><button class="btn" data-export ${api ? '' : 'disabled'}>Export to a file…</button><button class="btn" data-restorefile ${api ? '' : 'disabled'}>Restore from a file…</button></div>
          <h3>Restore from a backup</h3><ul class="weak" id="blist"><li><span class="small mute">Loading…</span></li></ul></section>
        <section class="sheet danger"><h3>Reset</h3>
          <p class="small">A backup is written before either of these.</p>
          <div class="acts"><button class="btn warn" data-resetprog>Reset progress, keep my questions</button></div>
          <p class="note">Clears answers, attempts, streaks and review boxes. Questions, notes, flags and settings stay.</p>
          <div class="acts"><button class="btn warn solid" data-wipe>Wipe everything</button></div>
          <p class="note">Deletes every question, attempt and setting. You will be asked to type WIPE.</p>
          <h3>About</h3><p class="small">CFA L1 Mock ${esc(info.version || '')}. Works fully offline.<br>Your data lives in <b>${esc(info.userData || '%APPDATA%\\CFA L1 Mock')}</b>; uninstalling or reinstalling does not delete it or the backups.</p></section>
      </div>
      <details class="sheet fold" id="topicsBox"><summary><h3>Topics and exam weights</h3><span class="small mute">Which topics are on, and their exam weights</span></summary>
        <p class="small ${s.weightsVerified ? '' : 'warn-t'}">${s.weightsVerified ? 'You marked these weights as checked.' : 'These are CFA Institute\'s 2027 Level I ranges as of December 2026. Compare them once with the Level I exam page on cfainstitute.org, then tick the box below.'}</p>
        <table class="wt" id="wt"><thead><tr><th>Active</th><th>Code</th><th>Topic</th><th class="r">Low %</th><th class="r">High %</th><th class="r">Mock share</th><th>Chapters</th></tr></thead><tbody>
        ${s.topics.map((t, i) => `<tr data-t="${i}"><td><label class="chk"><input type="checkbox" data-active ${t.active ? 'checked' : ''} aria-label="${esc(t.name)} active"><span class="box">✓</span></label></td><td><b>${esc(t.code)}</b></td><td>${esc(t.name)}</td><td class="r"><input type="number" data-lo min="0" max="100" step="0.5" value="${t.lo}" aria-label="${esc(t.code)} low"></td><td class="r"><input type="number" data-hi min="0" max="100" step="0.5" value="${t.hi}" aria-label="${esc(t.code)} high"></td><td class="r" data-share></td><td class="small mute">${s.tree.filter(c => c.topic === t.code).length || 'none yet'}</td></tr>`).join('')}</tbody></table>
        <div class="row">${App.ui.chk('wVerified', '1', 'I have checked these weights against CFA Institute', s.weightsVerified)}</div>
        <p class="note">Mock share is the part of the full mock each topic gets. Each session is half: the first five topics share session 1 and the other five share session 2, by the midpoint of their ranges. All ten subjects always show on Home and in Drill. Quick drills use the active ones, and importing questions for a subject makes it active. The full mock unlocks when all ten are active.</p>
        <div class="acts"><button class="btn solid" data-savetopics>Save topics</button><button class="btn ghost" data-resettopics>Restore default weights</button></div></details>
      <details class="sheet fold" id="treeBox"><summary><h3>Module tree</h3><span class="small mute">Chapters and modules for each topic</span></summary><p class="small">Rename, add, reorder or remove chapters and modules. Renaming a module code retags its questions. A module that still has questions cannot be removed.</p>
        <div id="treeEd"></div><div class="acts"><button class="btn solid" data-savetree>Save module tree</button><button class="btn ghost" data-undotree>Undo changes</button></div></details>`;
    const $ = sel => view.querySelector(sel);

    // ---- simple fields save on change
    view.addEventListener('change', async e => {
      const t = e.target;
      if (t.id === 'examDate' && t.value) await App.saveSettings({ examDate: t.value });
      if (t.id === 'dailyGoal') await App.saveSettings({ dailyGoal: Math.max(1, parseInt(t.value, 10) || 30) });
      if (t.id === 'bankTarget') await App.saveSettings({ bankTarget: Math.max(1, parseInt(t.value, 10) || 15) });
      if (t.dataset.studied != null) await App.saveSettings({ studied: Object.assign({}, s.studied, { [t.dataset.studied]: t.value }) });
      if (t.name === 'drillTimer' || t.name === 'hideMock' || t.name === 'reveal') await App.saveSettings({ timer: { drillTimer: !!view.querySelector('[name=drillTimer]:checked'), hideMockTimer: !!view.querySelector('[name=hideMock]:checked'), reveal: App.ui.val(view, 'reveal') } });
      if (t.name === 'theme') { await App.saveSettings({ theme: t.value }); App.applyTheme(t.value); }
      if (t.name === 'accent') { await App.saveSettings({ accent: t.value }); App.applyTheme(App.settings().theme); }
      if (t.name === 'remOn' || t.id === 'remTime') { await App.saveSettings({ reminder: { on: !!view.querySelector('[name=remOn]:checked'), time: $('#remTime').value || '19:00' } }); App.syncReminder(); }
      if (t.name === 'login' && api) { const r = await api.setOpenAtLogin(t.checked); await App.saveSettings({ openAtLogin: !!(r && r.on) }); if (r && !r.ok) App.toast(r.error || 'Windows did not accept that setting', true); }
      if (['examDate', 'dailyGoal', 'bankTarget'].includes(t.id) || t.dataset.studied != null || t.name === 'theme' || t.name === 'accent' || t.name === 'remOn' || t.id === 'remTime' || ['drillTimer', 'hideMock', 'reveal'].includes(t.name)) App.toast('Saved');
    });

    // ---- topics
    const shares = () => {
      const rows = [...view.querySelectorAll('#wt tbody tr')], tops = rows.map(r => ({ code: s.topics[r.dataset.t].code, lo: Number(r.querySelector('[data-lo]').value) || 0, hi: Number(r.querySelector('[data-hi]').value) || 0 }));
      const sh = config.mockShares(tops); rows.forEach((r, i) => { r.querySelector('[data-share]').textContent = (sh[tops[i].code] * 100).toFixed(1) + '%'; });
    };
    $('#wt').addEventListener('input', shares); shares();

    // ---- tree editor (works on a copy until saved)
    let work = cloneTree(s.tree);
    function cloneTree(tree) { return tree.map(c => ({ code: c.code, name: c.name, topic: c.topic, modules: c.modules.map(m => ({ code: m.code, name: m.name, orig: m.code })) })); }
    const counts = () => { const m = new Map(); for (const q of App.data.questions) m.set(q.module, (m.get(q.module) || 0) + 1); return m; };
    function drawTree() {
      const cnt = counts(), topics = [...new Set(s.topics.map(t => t.code))].filter(t => s.topics.find(x => x.code === t && x.active) || work.some(c => c.topic === t));
      const btns = (kind, i, j) => `<span class="acts"><button type="button" data-mv="${kind}" data-i="${i}" data-j="${j}" data-d="-1" aria-label="Move up">↑</button><button type="button" data-mv="${kind}" data-i="${i}" data-j="${j}" data-d="1" aria-label="Move down">↓</button><button type="button" data-rm="${kind}" data-i="${i}" data-j="${j}" aria-label="Remove">✕</button></span>`;
      $('#treeEd').innerHTML = topics.map(tc => `<h3>${esc(tc)} ${esc((s.topics.find(t => t.code === tc) || {}).name || '')}</h3>${work.map((c, i) => c.topic !== tc ? '' : `<div class="tree-ch">
          <div class="tree-row"><input type="text" data-cf="code" data-i="${i}" value="${esc(c.code)}" aria-label="Chapter code"><input type="text" data-cf="name" data-i="${i}" value="${esc(c.name)}" aria-label="Chapter name">${btns('ch', i, -1)}</div>
          <div class="tree-mods">${c.modules.map((m, j) => `<div class="tree-row"><input type="text" data-mf="code" data-i="${i}" data-j="${j}" value="${esc(m.code)}" aria-label="Module code"><input type="text" data-mf="name" data-i="${i}" data-j="${j}" value="${esc(m.name)}" aria-label="Module name"><span class="acts"><span class="small mute">${cnt.get(m.orig) || 0} q</span>${btns('mod', i, j).replace('<span class="acts">', '').replace(/<\/span>$/, '')}</span></div>`).join('')}
            <button type="button" class="btn sm ghost" data-addmod="${i}">Add module</button></div></div>`).join('')}
        <div class="acts"><button type="button" class="btn sm ghost" data-addch="${esc(tc)}">Add chapter to ${esc(tc)}</button></div>`).join('');
    }
    drawTree();
    $('#treeEd').addEventListener('input', e => {
      const t = e.target, i = Number(t.dataset.i);
      if (t.dataset.cf) work[i][t.dataset.cf] = t.value;
      if (t.dataset.mf) work[i].modules[Number(t.dataset.j)][t.dataset.mf] = t.value;
    });
    $('#treeEd').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const i = Number(b.dataset.i), j = Number(b.dataset.j), d = Number(b.dataset.d);
      if (b.dataset.mv === 'ch') { const k = i + d; if (k < 0 || k >= work.length || work[k].topic !== work[i].topic) return; [work[i], work[k]] = [work[k], work[i]]; }
      if (b.dataset.mv === 'mod') { const ms = work[i].modules, k = j + d; if (k < 0 || k >= ms.length) return; [ms[j], ms[k]] = [ms[k], ms[j]]; }
      if (b.dataset.rm === 'ch') { const n = work[i].modules.reduce((a, m) => a + (counts().get(m.orig) || 0), 0); if (n) return App.toast(`Move or delete the ${n} questions in ${work[i].code} first`, true); work.splice(i, 1); }
      if (b.dataset.rm === 'mod') { const m = work[i].modules[j], n = counts().get(m.orig) || 0; if (n) return App.toast(`${m.orig} still has ${n} question${n === 1 ? '' : 's'}: move or delete them in the bank first`, true); work[i].modules.splice(j, 1); }
      if (b.dataset.addmod != null) { const c = work[Number(b.dataset.addmod)]; c.modules.push({ code: c.code + '.' + (c.modules.length + 1), name: 'New module', orig: null }); }
      if (b.dataset.addch) { const tc = b.dataset.addch, n = work.filter(c => c.topic === tc).length; const at = work.map(c => c.topic).lastIndexOf(tc); work.splice(at < 0 ? work.length : at + 1, 0, { code: `${tc}-${n + 1}`, name: 'New chapter', topic: tc, modules: [{ code: `${tc}-${n + 1}.1`, name: 'New module', orig: null }] }); }
      drawTree();
    });

    async function saveTree() {
      const codes = new Set(), chCodes = new Set(), errs = [];
      for (const c of work) {
        c.code = c.code.trim(); c.name = c.name.trim();
        if (!c.code || !c.name) errs.push('Every chapter needs a code and a name');
        if (chCodes.has(c.code)) errs.push(`Chapter code ${c.code} is used twice`); chCodes.add(c.code);
        if (!c.modules.length) errs.push(`Chapter ${c.code} has no modules`);
        for (const m of c.modules) { m.code = m.code.trim(); m.name = m.name.trim(); if (!m.code || !m.name) errs.push(`Every module in ${c.code} needs a code and a name`); if (codes.has(m.code)) errs.push(`Module code ${m.code} is used twice`); codes.add(m.code); }
      }
      if (errs.length) return App.toast([...new Set(errs)][0], true);
      const ren = new Map(); for (const c of work) for (const m of c.modules) if (m.orig && m.orig !== m.code) ren.set(m.orig, m.code);
      const tree = work.map(c => ({ code: c.code, name: c.name, topic: c.topic, modules: c.modules.map(m => ({ code: m.code, name: m.name })) }));
      const retag = App.data.questions.filter(q => ren.has(q.module)).map(q => Object.assign({}, q, { module: ren.get(q.module) }));
      if (ren.size && !(await App.confirm('Save the module tree?', `${ren.size} module code${ren.size === 1 ? '' : 's'} changed: ${[...ren].map(([a, b]) => a + ' → ' + b).join(', ')}. ${retag.length} question${retag.length === 1 ? '' : 's'} will be retagged.`, 'Save'))) return;
      await App.backupNow('before-tree-change').catch(() => {});
      if (retag.length) await App.putQuestions(retag);
      if (ren.size) {
        const atts = App.data.attempts.filter(a => a.items.some(it => ren.has(it.q.module)));
        for (const a of atts) a.items.forEach(it => { if (ren.has(it.q.module)) it.q.module = ren.get(it.q.module); });
        if (atts.length) await db.putMany('attempts', atts);
      }
      const studied = Object.assign({}, s.studied);
      for (const t of Object.keys(studied)) { if (ren.has(studied[t])) studied[t] = ren.get(studied[t]); if (studied[t] && !codes.has(studied[t])) studied[t] = ''; }
      const saved = (s.savedConfigs || []).map(c => c.cfg && c.cfg.scope && c.cfg.scope.modules ? Object.assign({}, c, { cfg: Object.assign({}, c.cfg, { scope: Object.assign({}, c.cfg.scope, { modules: c.cfg.scope.modules.map(m => ren.get(m) || m) }) }) }) : c);
      await App.saveSettings({ tree, studied, savedConfigs: saved });
      App.toast('Module tree saved'); App.go('settings');
    }

    // ---- backups list
    async function loadBackups() {
      const ul = $('#blist'); if (!api) { ul.innerHTML = '<li><span class="small mute">Backups need the desktop app.</span></li>'; return; }
      try {
        const list = await api.listBackups();
        ul.innerHTML = list.length ? list.map(b => `<li><div><b class="num">${esc(new Date(b.mtime).toLocaleString())}</b><div class="small mute">${esc(b.name)} · ${Math.max(1, Math.round(b.size / 1024))} KB</div></div><span></span><button class="btn sm" data-restore="${esc(b.name)}">Restore</button></li>`).join('') : '<li><span class="small mute">No backups yet.</span></li>';
      } catch (e) { ul.innerHTML = `<li><span class="small warn-t">Could not read the backups folder: ${esc(e.message || e)}</span></li>`; }
    }
    loadBackups();

    async function restoreText(text, label) {
      const p = backup.parse(text);
      if (!p.ok) return App.toast(p.error, true);
      const b = p.backup, c = b.counts || {};
      const ok = await App.confirm('Restore this backup?', `${label}: made ${new Date(b.created).toLocaleString()}, with ${c.questions || 0} questions and ${c.attempts || 0} attempts. Everything in the app now is replaced. A backup of the current state is written first.`, 'Restore', true);
      if (!ok) return;
      await App.backupNow('before-restore').catch(() => {});
      await App.restoreData(b.data);
      App.toast('Restored'); App.go('dashboard');
    }

    view.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-savetopics')) {
        const topics = s.topics.map((t, i) => { const r = view.querySelector(`#wt tr[data-t="${i}"]`); return Object.assign({}, t, { active: r.querySelector('[data-active]').checked, lo: Number(r.querySelector('[data-lo]').value) || 0, hi: Number(r.querySelector('[data-hi]').value) || 0 }); });
        const bad = topics.find(t => t.hi < t.lo); if (bad) return App.toast(`${bad.code}: high must not be below low`, true);
        if (!topics.some(t => t.active)) return App.toast('Keep at least one topic active', true);
        const empty = topics.filter(t => t.active && !s.tree.some(c => c.topic === t.code)).map(t => t.code);
        await App.saveSettings({ topics, weightsVerified: !!view.querySelector('[name=wVerified]:checked') });
        App.toast(empty.length ? `Saved. ${empty.join(', ')} ${empty.length === 1 ? 'has' : 'have'} no chapters yet: add them in the module tree below.` : 'Topics saved', !!empty.length);
        App.go('settings');
      }
      if (b.hasAttribute('data-resettopics')) { if (await App.confirm('Restore default weights?', 'Ranges go back to CFA Institute\'s 2027 ones, and the "checked" tick is cleared. Active topics stay as they are.', 'Restore')) { const topics = s.topics.map(t => { const d = config.TOPICS.find(x => x.code === t.code); return d ? Object.assign({}, t, { lo: d.lo, hi: d.hi, name: d.name }) : t; }); await App.saveSettings({ topics, weightsVerified: false }); App.go('settings'); } }
      if (b.hasAttribute('data-savetree')) saveTree();
      if (b.hasAttribute('data-undotree')) { work = cloneTree(s.tree); drawTree(); }
      if (b.hasAttribute('data-backup')) { const r = await App.backupNow('manual'); App.toast(r && r.ok ? 'Backup written: ' + r.name : 'Backup failed: ' + (r && r.error), !(r && r.ok)); loadBackups(); }
      if (b.hasAttribute('data-openfolder')) api.openBackupFolder();
      if (b.hasAttribute('data-export')) { const data = await db.exportAll(); const r = await api.exportBackup(JSON.stringify(backup.make(data, 'export'), null, 1)); if (r && r.ok) App.toast('Exported to ' + r.path); else if (r && r.error) App.toast(r.error, true); }
      if (b.hasAttribute('data-restorefile')) { const r = await api.openBackupFile(); if (r && r.ok) restoreText(r.text, r.name); else if (r && r.error) App.toast(r.error, true); }
      if (b.dataset.restore) { const r = await api.readBackup(b.dataset.restore); if (r && r.ok) restoreText(r.text, r.name); else App.toast((r && r.error) || 'Could not read that backup', true); }
      if (b.hasAttribute('data-resetprog')) {
        if (!(await App.confirm('Reset progress?', 'Answers, attempts, streaks and review boxes are cleared. Your questions, notes, flags and settings stay. A backup is written first.', 'Reset progress', true))) return;
        await App.backupNow('before-reset').catch(() => {});
        await db.clear('qstats'); await db.clear('attempts'); await db.delKV('session');
        await App.load(); App.refreshBadges(); App.toast('Progress reset'); App.go('dashboard');
      }
      if (b.hasAttribute('data-wipe')) {
        const v = await App.dialog({
          title: 'Wipe everything?', body: '<p>This deletes every question, attempt, note and setting in the app. A backup is written to your backups folder first.</p><div class="form"><label>Type WIPE to confirm<input type="text" id="wipeTxt" autocomplete="off"></label></div>',
          buttons: [{ label: 'Cancel', value: 'cancel', cls: 'ghost' }, { label: 'Wipe everything', value: 'ok', cls: 'warn solid' }],
          validate: (x, d) => d.querySelector('#wipeTxt').value.trim() === 'WIPE' ? '' : 'Type WIPE in capitals to confirm',
          onOpen: d => d.querySelector('#wipeTxt').focus()
        });
        if (v !== 'ok') return;
        await App.backupNow('before-wipe').catch(() => {});
        await db.replaceAll({ questions: [], qstats: [], attempts: [], kv: [{ key: 'seeded', value: true }] });
        await App.load(); App.applyTheme(App.settings().theme); App.syncReminder(); App.refreshBadges();
        App.toast('Everything wiped. The backup is in your backups folder.'); App.go('dashboard');
      }
    });
  };
})();
