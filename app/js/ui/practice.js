/* Drill setup, mock setup (with shortfall check), mistake review and saved configs. */
(function () {
  'use strict';
  const { util, config, assemble, srs, scoring } = window.CFA;
  const App = window.App, esc = util.esc;
  const KIND = { drill: 'Drill', review: 'Mistake review', mistakes: 'Mistake drill', retake: 'Retake' };
  for (const k of Object.keys(config.MOCKS)) KIND[k] = config.MOCKS[k].label;
  App.KIND = KIND;

  const seg = (name, opts, cur) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${esc(v)}" ${String(v) === String(cur) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
  const chk = (name, value, label, on, extra) => `<label class="chk"><input type="checkbox" name="${name}" value="${esc(value)}" ${on ? 'checked' : ''} ${extra || ''}><span class="box">✓</span><span>${label}</span></label>`;
  const val = (root, name) => { const el = root.querySelector(`input[name="${name}"]:checked`); return el ? el.value : null; };
  const rad = (name, value, label, on, off) => `<label class="chk rad"><input type="radio" name="${name}" value="${esc(value)}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span class="box">✓</span><span>${label}</span></label>`;
  const vals = (root, name) => [...root.querySelectorAll(`input[name="${name}"]:checked`)].map(i => i.value);
  App.ui = { seg, chk, val, vals };

  function countBy(qs) { const m = new Map(); for (const q of qs) if (!q.reported) m.set(q.module, (m.get(q.module) || 0) + 1); return m; }

  // ---------------------------------------------------------------- shortfall and start helpers
  function shortfallTable(rows) {
    return `<table class="wt"><thead><tr><th>Chapter</th><th class="r">Wanted</th><th class="r">Found</th><th class="r">In bank</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${esc(r.chapter)}</b> ${esc(r.name)}</td><td class="r">${r.want}</td><td class="r ${r.got < r.want ? 'warn-t' : ''}">${r.got}</td><td class="r">${r.have}</td></tr>`).join('')}</tbody></table>`;
  }
  /** For a subject with one chapter: what each module gives, so a gap in the bank is easy to see. */
  function moduleTable(rows) {
    return `<table class="wt"><thead><tr><th>Module</th><th class="r">In this mock</th><th class="r">In bank</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(App.moduleLabel(r.module))}</td><td class="r">${r.got}</td><td class="r ${r.have ? '' : 'warn-t'}">${r.have}</td></tr>`).join('')}</tbody></table>`;
  }
  /** For the full mock: how many questions each session has, and on which subjects. */
  function sessionLines(sessions) {
    const subs = config.subjects(App.settings()), name = c => (subs.find(t => t.code === c) || { name: c }).name;
    return sessions.map((qs, i) => `<p class="small" data-sess="${i + 1}"><b>Session ${i + 1}: ${qs.length} question${qs.length === 1 ? '' : 's'}.</b> ${config.EXAM_SESSIONS[i].map(c => `${esc(name(c))} ${qs.filter(q => q.topic === c).length}`).join(', ')}.</p>`).join('');
  }
  /** "Economics mock", "Long Economics mock"; Quant and the full mock keep their own names. */
  function mockTitle(kind, topic, examDay) {
    if (kind === 'full' && examDay) return 'Exam day';
    if (config.MOCKS[kind].topic || kind === 'full') return KIND[kind];
    const t = config.subjects(App.settings()).find(x => x.code === topic), name = t ? t.name : topic || 'Subject';
    return kind === 'subjectLong' ? `Long ${name} mock` : `${name} mock`;
  }
  /** Module in the chapter with the fewest questions: the best place to "go fill". */
  function thinnestModule(chapterCode) {
    const ch = App.settings().tree.find(c => c.code === chapterCode); if (!ch || !ch.modules.length) return '';
    const st = config.studiedSet(App.settings()), counts = countBy(App.data.questions);
    const mods = ch.modules.filter(m => st.has(m.code));
    return (mods.length ? mods : ch.modules).slice().sort((a, b) => (counts.get(a.code) || 0) - (counts.get(b.code) || 0))[0].code;
  }

  App.startDrill = async function (cfg) {
    const s = App.settings();
    const r = assemble.pickDrill({ questions: App.data.questions, stats: App.data.stats, settings: s, scope: cfg.scope, diff: cfg.diff, count: cfg.count, order: cfg.order });
    const mods = cfg.scope.type === 'modules' ? cfg.scope.modules : config.modules(s.tree).filter(m => (cfg.scope.chapters || []).includes(m.chapter)).map(m => m.code);
    if (!r.items.length) {
      const v = await App.dialog({ title: 'No questions to drill', body: `<p>Nothing in your bank matches this drill${cfg.order === 'weakest' ? ' (weakest-first only uses modules up to your studied-up-to marker)' : ''}${cfg.diff && cfg.diff !== 'any' ? ` at ${esc(config.DIFFS[cfg.diff])} difficulty` : ''}.</p><p class="mute">Import questions for these modules, or widen the drill.</p>`, buttons: [{ label: 'Close', value: 'cancel', cls: 'ghost' }, { label: 'Go fill it', value: 'fill', cls: 'solid' }] });
      if (v === 'fill') App.go('import', { module: mods[0] || '' });
      return;
    }
    if (r.shortfall) {
      const v = await App.dialog({ title: 'Not enough questions yet', body: `<p>You asked for <b>${cfg.count}</b>, and <b>${r.items.length}</b> match. Start with ${r.items.length}, or add more first.</p>`, buttons: [{ label: 'Cancel', value: 'cancel', cls: 'ghost' }, { label: 'Go fill it', value: 'fill' }, { label: `Start with ${r.items.length}`, value: 'start', cls: 'solid' }] });
      if (v === 'fill') return App.go('import', { module: mods[0] || '' });
      if (v !== 'start') return;
    }
    const n = r.items.length, timed = !!cfg.timer;
    App.newSession({
      kind: cfg.kind || 'drill', title: cfg.title || drillTitle(cfg), view: 'booklet', reveal: cfg.reveal || 'each', timed,
      parts: [{ from: 0, to: n, totalMs: timed ? n * config.PACE_SEC * 1000 : null }], questions: r.items, config: cfg
    });
  };

  function drillTitle(cfg) {
    const s = App.settings(), sc = cfg.scope;
    let what;
    if (sc.type === 'modules') what = sc.modules.length === 1 ? App.moduleLabel(sc.modules[0]) : `${sc.modules.length} modules`;
    else {
      // whole subjects go by their own name; anything else by chapter
      const want = new Set(sc.chapters || []), whole = config.subjects(s).filter(t => t.chapters.length && t.chapters.every(c => want.has(c.code)));
      if (whole.length && whole.reduce((a, t) => a + t.chapters.length, 0) === want.size) { what = whole.length > 2 ? `${whole.length} subjects` : whole.map(t => t.name).join(' and '); return `Drill · ${sc.type === 'mix' ? 'Chapter mix: ' : ''}${what}`; }
      const names = (sc.chapters || []).map(c => { const ch = s.tree.find(x => x.code === c); return ch ? `${ch.code} ${ch.name}` : c; }); what = names.length === 1 ? names[0] : `${names.length} chapters`; if (sc.type === 'mix') what = 'Chapter mix: ' + what; }
    return `Drill · ${what}`;
  }

  /** Mock start: always show what was assembled; flag any shortfall and offer start anyway or go fill. */
  App.startMock = async function (kind, opts) {
    opts = opts || {};
    const s = App.settings(), M = config.MOCKS[kind];
    if (kind === 'full' && !s.topics.every(t => t.active)) return App.toast('The full mock unlocks when all ten topics are active.', true);
    const topic = config.mockTopic(kind, opts), subject = topic && config.subjects(s).find(t => t.code === topic), title = mockTitle(kind, topic, opts.examDay);
    if (kind !== 'full' && !(subject && subject.modules.length)) return App.toast('That subject has no modules any more. Pick another one.', true);
    const r = kind === 'full'
      ? assemble.assembleFull({ questions: App.data.questions, stats: App.data.stats, settings: s })
      : assemble.assembleMock({ questions: App.data.questions, stats: App.data.stats, settings: s, n: M.n, topic });
    const byModule = r.alloc.length === 1 && r.modules, table = byModule ? moduleTable(r.modules) : shortfallTable(r.alloc);
    const got = r.items.length;
    if (!got) {
      const v = await App.dialog({ title: 'No questions for this mock yet', body: `<p>Your bank has no ${subject ? esc(subject.name) + ' ' : ''}questions in the modules you have studied. Mocks only draw from modules up to your studied-up-to marker.</p>${table}`, buttons: [{ label: 'Close', value: 'cancel', cls: 'ghost' }, { label: 'Go fill it', value: 'fill', cls: 'solid' }] });
      if (v === 'fill') App.go('import', { module: r.alloc[0] ? thinnestModule(r.alloc[0].chapter) : '' });
      return;
    }
    const perQ = kind === 'full' ? M.minutesPerSession * 60000 / M.perSession : M.minutes * 60000 / M.n;
    const short = r.shortfall.length > 0;
    const mins = kind === 'full' ? `2 sessions of ${M.perSession} questions, ${M.minutesPerSession} minutes each` : `${got} questions in ${util.fmtClock(got * perQ)}`;
    const empty = byModule ? r.modules.filter(m => !m.have).length : 0;
    const body = `${short ? `<p class="warn-t"><b>Short by ${r.wanted - got} question${r.wanted - got === 1 ? '' : 's'}.</b> ${byModule ? `Your bank has ${got} ${esc(subject.name)} question${got === 1 ? '' : 's'} in the modules you have studied.` : 'The chapters marked below do not have enough unused questions.'} Start with ${got} (time scales to ${config.PACE_SEC} seconds a question), or add more first.</p>` : `<p>${esc(mins)}. Unseen questions first, then the ones you saw longest ago. No repeats.</p>`}
      ${empty ? `<p>${empty} of these ${r.modules.length} modules ${empty === 1 ? 'has' : 'have'} no questions yet, so this mock cannot test ${empty === 1 ? 'it' : 'them'}.</p>` : ''}
      ${kind === 'full' ? sessionLines(r.sessions) : ''}
      ${table}
      <p class="note">${opts.examDay ? 'Exam-day screen: a short introduction comes first, and the clock starts when you press Start.' : 'Exam conditions: one question per screen, no explanations until the end.'} Unanswered questions score zero and there is no penalty for guessing.</p>`;
    const buttons = [{ label: 'Cancel', value: 'cancel', cls: 'ghost' }];
    if (short) buttons.push({ label: 'Go fill it', value: 'fill' });
    buttons.push({ label: short ? `Start anyway with ${got}` : 'Begin', value: 'start', cls: 'solid' });
    const v = await App.dialog({ title: `${title}: ready`, body, buttons });
    if (v === 'fill') return App.go('import', { module: thinnestModule(r.shortfall[0].chapter) });
    if (v !== 'start') return;
    let parts;
    if (kind === 'full') {
      let from = 0; parts = [];
      for (const { length } of r.sessions) if (length) { parts.push({ from, to: from + length, totalMs: Math.round(length * perQ) }); from += length; }
    } else parts = [{ from: 0, to: got, totalMs: Math.round(got * perQ) }];
    App.newSession({ kind, title, view: 'exam', reveal: 'end', timed: true, parts, questions: r.items, stage: opts.examDay ? 'intro' : 'run',
      config: Object.assign({ kind, topic: topic || undefined, breakOn: !!opts.examDay || opts.breakOn !== false, fullscreen: !!opts.fullscreen }, opts.examDay ? { examDay: true } : {}), hideTimer: opts.hideTimer != null ? opts.hideTimer : s.timer.hideMockTimer, fullscreen: !!opts.fullscreen });
  };

  /** Retake only the missed (and blank) questions from an attempt that are still in the bank. */
  App.retakeMissed = async function (att) {
    const sc = scoring.scoreAttempt(att, App.settings().tree);
    const qs = sc.misses.map(i => App.qById(att.items[i].qid)).filter(Boolean);
    if (!qs.length) return App.toast(sc.misses.length ? 'Those questions are no longer in your bank.' : 'Nothing missed in that attempt.');
    const exam = (config.isMock(att.kind) || att.kind === 'retake') && att.timed;
    App.newSession({
      kind: 'retake', title: `Retake: missed from ${att.title}`, view: exam ? 'exam' : 'booklet', reveal: exam ? 'end' : 'each', timed: !!att.timed,
      parts: [{ from: 0, to: qs.length, totalMs: att.timed ? qs.length * config.PACE_SEC * 1000 : null }], questions: util.shuffle(qs), config: { from: att.id },
      hideTimer: App.settings().timer.hideMockTimer
    });
  };

  // ---------------------------------------------------------------- saved configs
  async function saveConfig(kind, cfg, suggested) {
    const name = await App.dialog({
      title: 'Save this setup', body: `<div class="form"><label>Name<input type="text" id="cfgName" maxlength="60" value="${esc(suggested)}"></label></div>`,
      buttons: [{ label: 'Cancel', value: 'cancel', cls: 'ghost' }, { label: 'Save', value: 'ok', cls: 'solid' }],
      validate: (v, d) => d.querySelector('#cfgName').value.trim() ? '' : 'Give it a name',
      collect: (v, d) => d.querySelector('#cfgName').value.trim(), onOpen: d => d.querySelector('#cfgName').select()
    });
    if (!name) return;
    const list = (App.settings().savedConfigs || []).concat({ id: util.uid(), name, kind, cfg });
    await App.saveSettings({ savedConfigs: list }); App.toast('Saved'); App.go(App.route, App.params);
  }
  function savedList(kinds) {
    const list = (App.settings().savedConfigs || []).filter(c => kinds.includes(c.kind));
    if (!list.length) return '<p class="small mute">Nothing saved yet.</p>';
    return `<ul class="weak">${list.map(c => `<li><div><b>${esc(c.name)}</b><div class="small mute">${esc(config.isMock(c.kind) ? mockTitle(c.kind, config.mockTopic(c.kind, c.cfg), c.cfg.examDay) + (c.cfg.examDay && c.kind !== 'full' ? ' · exam-day screen' : '') : KIND[c.kind] || c.kind)}${c.kind === 'drill' ? ` · ${c.cfg.count} questions · ${esc(c.cfg.order)}-first` : ''}</div></div><button class="btn sm solid" data-runcfg="${esc(c.id)}">Start</button><button class="btn sm ghost" data-delcfg="${esc(c.id)}" aria-label="Delete ${esc(c.name)}">Delete</button></li>`).join('')}</ul>`;
  }
  function savedHandlers(view) {
    view.addEventListener('click', async e => {
      const run = e.target.closest('[data-runcfg]'), del = e.target.closest('[data-delcfg]');
      if (run) { const c = App.settings().savedConfigs.find(x => x.id === run.dataset.runcfg); if (!c) return; if (c.kind === 'drill') App.startDrill(c.cfg); else App.startMock(c.kind, c.cfg); }
      if (del) { await App.saveSettings({ savedConfigs: App.settings().savedConfigs.filter(x => x.id !== del.dataset.delcfg) }); App.go(App.route, App.params); }
    });
  }

  // ---------------------------------------------------------------- Drill view
  App.views.drill = function (view, params) {
    const s = App.settings(), tree = s.tree, counts = countBy(App.data.questions), studied = config.studiedSet(s);
    const subs = config.subjects(s), chs = subs.filter(t => t.active).flatMap(t => t.chapters);
    const pre = params && params.modules ? new Set(params.modules) : null, preTopic = params && params.topic;
    const has = mods => mods.reduce((a, m) => a + (counts.get(m.code) || 0), 0), known = mods => mods.some(m => studied.has(m.code));
    const nTxt = (n, mods) => `<span class="mute small">${n}\u00a0q${known(mods) ? '' : ' · not\u00a0studied'}</span>`;
    const chOn = (t, c) => preTopic ? t.code === preTopic : !pre && t.active && known(c.modules);
    const mod = m => chk('mod', m.code, `<b>${esc(m.code)}</b> ${esc(m.name)} ${nTxt(counts.get(m.code) || 0, [m])}`, pre && pre.has(m.code));
    /** One subject: its own tick box, how much of it is picked, and a button that opens its chapters or modules. */
    const pick = (kind, t) => {
      if (!t.modules.length) return '';
      const n = has(t.modules), flat = kind === 'ch' && t.chapters.length === 1, what = kind === 'ch' ? 'chapter' : 'module', shown = pre && kind === 'mod' && t.modules.some(m => pre.has(m.code));
      const label = `<b>${esc(t.name)}</b> ${n ? nTxt(n, t.modules) : '<span class="mute small">no\u00a0questions\u00a0yet</span>'}`;
      const kids = kind === 'ch' ? `<div class="picks">${t.chapters.map(c => chk('ch', c.code, `<b>${esc(c.code)}</b> ${esc(c.name)} ${nTxt(has(c.modules), c.modules)}`, chOn(t, c))).join('')}</div>`
        : t.chapters.map(c => `${t.chapters.length > 1 ? `<h4>${esc(c.code)} ${esc(c.name)}</h4>` : ''}<div class="picks">${c.modules.map(mod).join('')}</div>`).join('');
      return `<div class="sj ${n ? '' : 'nil'}" data-topic="${esc(t.code)}"><div class="sjh">${flat ? chk('ch', t.chapters[0].code, label, chOn(t, t.chapters[0])) : chk('sub', t.code, label, false)}
        <span class="sje">${n ? '' : `<button type="button" class="linkish small" data-fill="${esc(t.modules[0].code)}">Get questions</button>`}${flat ? '' : `<button type="button" class="sjx" data-exp aria-expanded="${!!shown}" aria-label="${esc(t.name)}: show its ${what}s"><span data-picked data-what="${what}s"></span></button>`}</span></div>${flat ? '' : `<div class="sjb" ${shown ? '' : 'hidden'}>${kids}</div>`}</div>`;
    };
    const t = s.timer;
    view.innerHTML = `
      <div class="page-h"><h2>Drill</h2><p>Pick subjects, chapters or modules, set the count, and go.</p></div>
      <div class="cols-side wide">
        <form class="sheet" id="drillForm">
          <fieldset><legend>What to drill</legend>${seg('scope', [['chapters', 'Subjects'], ['modules', 'Modules'], ['mix', 'Chapter mix']], pre ? 'modules' : 'chapters')}
            <p class="note" id="mixNote" hidden>Chapter mix spreads questions across every module of the chapters you pick: use it for the recap lectures.</p>
            <div id="chBox" class="sjs">${subs.map(t => pick('ch', t)).join('')}</div>
            <div id="modBox" class="sjs" hidden>${subs.map(t => pick('mod', t)).join('')}</div>
            <div class="acts"><button type="button" class="btn sm ghost" data-all>Select all</button><button type="button" class="btn sm ghost" data-none>Clear</button></div></fieldset>
          <fieldset><legend>Difficulty</legend>${seg('diff', [['any', 'Any'], ['warm', 'Warm-up'], ['exam', 'Exam level'], ['hard', 'Hard']], 'any')}</fieldset>
          <fieldset><legend>How many</legend><div class="row">${seg('count', [['10', '10'], ['20', '20'], ['30', '30'], ['custom', 'Custom']], '10')}<input type="number" id="customN" min="1" max="500" value="15" aria-label="Custom number of questions" hidden></div></fieldset>
          <fieldset><legend>Order</legend>${seg('order', [['unseen', 'Unseen first'], ['weakest', 'Weakest first'], ['random', 'Random']], 'unseen')}
            <p class="note">Weakest first only uses modules up to your studied-up-to marker.</p></fieldset>
          <fieldset><legend>Timer and answers</legend><div class="row">${chk('timer', '1', `Timer at exam pace (${config.PACE_SEC} s a question)`, t.drillTimer)}</div>
            <div class="row">${seg('reveal', [['each', 'Show answers as I go'], ['end', 'Show answers at the end']], t.reveal)}</div></fieldset>
          <p class="note" id="avail"></p>
          <div class="acts"><button type="submit" class="go">Start drill</button><button type="button" class="btn ghost" data-save>Save this setup</button></div>
        </form>
        <div>
          <section class="sheet"><h3>Saved setups</h3>${savedList(['drill'])}</section>
          <section class="sheet"><h3>Quick picks</h3><div class="acts">
            <button class="btn sm" data-quick="weak">10 from my weakest modules</button>
            <button class="btn sm" data-quick="mixall">20, chapter mix, everything studied</button>
            <button class="btn sm" data-quick="unseen">20 I have never seen</button></div></section>
        </div>
      </div>`;
    const form = view.querySelector('#drillForm');
    const read = () => {
      const scope = val(form, 'scope'), cn = val(form, 'count');
      const count = cn === 'custom' ? Math.max(1, Math.min(500, parseInt(form.querySelector('#customN').value, 10) || 0)) : Number(cn);
      return { scope: scope === 'modules' ? { type: 'modules', modules: vals(form, 'mod') } : { type: scope, chapters: vals(form, 'ch') }, diff: val(form, 'diff'), count, order: val(form, 'order'), timer: !!form.querySelector('input[name=timer]:checked'), reveal: val(form, 'reveal') };
    };
    const sync = e => {
      // a subject's box ticks everything inside it, and shows a dash when only part is picked
      if (e && e.target && e.target.name === 'sub') e.target.closest('.sj').querySelectorAll('.sjb input').forEach(i => { i.checked = e.target.checked; });
      form.querySelectorAll('.sj input[name=sub]').forEach(b => {
        const row = b.closest('.sj'), kids = [...row.querySelectorAll('.sjb input')], on = kids.filter(i => i.checked).length, tag = row.querySelector('[data-picked]');
        b.checked = on === kids.length; b.indeterminate = on > 0 && on < kids.length;
        tag.textContent = `${on ? `${on} of ` : ''}${kids.length} ${tag.dataset.what}`;
      });
      const sc = val(form, 'scope');
      form.querySelector('#chBox').hidden = sc === 'modules'; form.querySelector('#modBox').hidden = sc !== 'modules';
      form.querySelector('#mixNote').hidden = sc !== 'mix';
      form.querySelector('#customN').hidden = val(form, 'count') !== 'custom';
      const cfg = read(), picked = cfg.scope.type === 'modules' ? cfg.scope.modules.length : cfg.scope.chapters.length;
      const r = picked ? assemble.pickDrill({ questions: App.data.questions, stats: App.data.stats, settings: s, scope: cfg.scope, diff: cfg.diff, count: cfg.count, order: cfg.order }) : null;
      form.querySelector('#avail').textContent = !picked ? `Pick at least one ${cfg.scope.type === 'modules' ? 'module' : 'subject'}.` : `${r.available} question${r.available === 1 ? '' : 's'} match${r.shortfall ? `: ${r.shortfall} short of ${cfg.count}` : ''}.`;
      form.querySelector('#avail').classList.toggle('warn', !picked || !!r.shortfall);
    };
    form.addEventListener('change', sync); form.addEventListener('input', sync); sync();
    form.addEventListener('submit', e => {
      e.preventDefault(); const cfg = read();
      if (!(cfg.scope.type === 'modules' ? cfg.scope.modules.length : cfg.scope.chapters.length)) return App.toast('Pick what to drill first', true);
      App.startDrill(cfg);
    });
    view.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-all') || b.hasAttribute('data-none')) {
        const box = val(form, 'scope') === 'modules' ? '#modBox' : '#chBox';
        form.querySelectorAll(box + ' input[type=checkbox]').forEach(i => { i.checked = b.hasAttribute('data-all'); }); sync();
      }
      if (b.hasAttribute('data-exp')) { const box = b.closest('.sj').querySelector('.sjb'); box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); }
      if (b.dataset.fill) App.go('import', { module: b.dataset.fill });
      if (b.hasAttribute('data-save')) { const cfg = read(); saveConfig('drill', cfg, drillTitle(cfg).replace('Drill · ', '')); }
      const q = b.dataset.quick, allCh = chs.map(c => c.code);
      if (q === 'weak') App.startDrill({ scope: { type: 'chapters', chapters: allCh }, diff: 'any', count: 10, order: 'weakest', timer: false, reveal: 'each', title: 'Drill · Weakest modules' });
      if (q === 'mixall') App.startDrill({ scope: { type: 'mix', chapters: allCh.filter(c => assemble.studiedChapters(s, chs.find(x => x.code === c).topic).some(x => x.code === c)) }, diff: 'any', count: 20, order: 'unseen', timer: s.timer.drillTimer, reveal: s.timer.reveal, title: 'Drill · Chapter mix, everything studied' });
      if (q === 'unseen') App.startDrill({ scope: { type: 'chapters', chapters: allCh }, diff: 'any', count: 20, order: 'unseen', timer: s.timer.drillTimer, reveal: s.timer.reveal, title: 'Drill · Never seen' });
    });
    savedHandlers(view);
  };

  // ---------------------------------------------------------------- Mocks view
  App.views.mocks = function (view, params) {
    const s = App.settings(), M = config.MOCKS, allActive = s.topics.every(t => t.active), studied = config.studiedSet(s), counts = countBy(App.data.questions);
    const total = mods => mods.reduce((a, m) => a + (counts.get(m.code) || 0), 0), done = App.data.attempts.filter(a => a.finished);
    const last = new Map(); for (const a of done) { const t = config.mockTopic(a.kind, a.config); if (t && !last.has(t)) last.set(t, a); }
    // a mock only asks what is studied, so that is the number to show
    const subs = config.subjects(s).filter(t => t.modules.length).map(t => Object.assign({}, t, { ready: total(t.modules.filter(m => studied.has(m.code))), all: total(t.modules) }));
    const want = [params && params.topic, ...last.keys()].find(c => subs.some(t => t.code === c && t.ready)), first = subs.find(t => t.ready), pick = want || (first && first.code);
    const pctOf = a => { const sc = scoring.scoreAttempt(a, s.tree); return `<span class="chip ${sc.pct >= config.PRACTICE_TARGET ? 'blue' : 'coral'}">${Math.round(sc.pct)}%</span>`; };
    const row = t => `<div class="sj ${t.ready ? '' : 'nil'}" data-topic="${esc(t.code)}"><div class="sjh">
        ${rad('topic', t.code, `<b>${esc(t.name)}</b> <span class="mute small">${t.ready ? `${t.ready}\u00a0q` : t.all ? 'none\u00a0studied\u00a0yet' : 'no\u00a0questions\u00a0yet'}</span>`, t.code === pick, !t.ready)}
        <span class="sje">${last.has(t.code) ? `<span class="small mute">last mock</span>${pctOf(last.get(t.code))}` : ''}${t.all ? '' : `<button type="button" class="linkish small" data-fill="${esc(t.modules[0].code)}">Get questions</button>`}</span></div></div>`;
    const len = k => `${M[k].n} questions · ${util.fmtClock(M[k].minutes * 60000)}`;
    const rows = done.slice(0, 12).map(a => { const sc = scoring.scoreAttempt(a, s.tree); return `<li><div><b>${esc(a.title)}</b><div class="small mute">${esc(new Date(a.created).toLocaleString())} · ${sc.correct}/${sc.total}${a.autoSubmitted ? ' · time ran out' : ''}</div></div>${pctOf(a)}<span class="acts"><button class="btn sm" data-view="${esc(a.id)}">Results</button>${sc.misses.length ? `<button class="btn sm ghost" data-retake="${esc(a.id)}">Retake ${sc.misses.length} missed</button>` : ''}</span></li>`; }).join('');
    view.innerHTML = `
      <div class="page-h"><h2>Mock exams</h2><p>Exam conditions: one question per screen, a navigator and a countdown.</p></div>
      <div class="cols-side wide">
        <form class="sheet" id="mockForm">
          <fieldset><legend>Subject mock</legend><div class="sjs">${subs.map(row).join('')}</div></fieldset>
          <fieldset><legend>Length</legend>${seg('len', [['short', len('subject')], ['long', len('subjectLong')]], 'short')}</fieldset>
          <fieldset><legend>Screen</legend>${seg('screen', [['practice', 'Practice'], ['exam', 'Exam day']], 'practice')}
            <p class="note">Exam day is the plain screen of the exam: no topic, pace, confidence or shortcut keys; with a highlighter and a question list.</p></fieldset>
          <p class="note" id="mockNote"></p>
          <div class="acts"><button type="submit" class="go" data-begin>Begin</button><button type="button" class="btn ghost" data-savesub>Save this setup</button></div>
        </form>
        <div>
          <section class="sheet" data-card="examday"><h3>Exam day</h3><p>The whole exam as you will sit it: a short introduction, 90 questions in 2:15, an optional 30-minute break, then 90 more. A plain screen with a clock and the exam’s tools, and no hints.</p>
            ${allActive ? '' : '<p class="note warn">Unlocks when all ten topics are switched on in Settings. Until then, a subject mock can use the same screen.</p>'}
            <div class="acts"><button class="btn solid" data-examday ${allActive ? '' : 'disabled'}>Begin exam day</button></div></section>
          <section class="sheet"><h3>Full mock</h3><p class="big num">${M.full.n}<span> q</span></p><p>Two sessions of ${M.full.perSession}, ${M.full.minutesPerSession} minutes each, topic mix by exam weights, optional break. As in the exam, session 1 is Ethics, Quant, Economics, FSA and Corporate Finance; session 2 is the other five.</p>
            ${allActive ? '' : '<p class="note warn">Unlocks when all ten topics are switched on in Settings.</p>'}
            <div class="acts"><button class="btn solid" data-mock="full" ${allActive ? '' : 'disabled'}>Begin full mock</button><button class="btn sm ghost" data-savemock="full" ${allActive ? '' : 'disabled'}>Save setup</button></div></section>
          <section class="sheet"><h3>Options</h3><div class="stackrow">
            ${chk('hide', '1', 'Start with the timer hidden', s.timer.hideMockTimer)}
            ${chk('fs', '1', 'Full screen while the mock runs', true)}
            ${chk('brk', '1', 'Break screen between full-mock sessions', true)}</div>
            <p class="note">Exam day always shows its clock and its break. Keys on the practice screen: A/B/C answer, Shift+A/B/C strike an option out (or right-click it), F flag, ← → move, 1/2/3 confidence. F11 toggles full screen; Esc does not end a mock.</p></section>
          <section class="sheet"><h3>Saved mock setups</h3>${savedList(Object.keys(M))}</section>
        </div>
      </div>
      <section class="sheet"><h3>Recent results</h3>${rows ? `<ul class="weak">${rows}</ul>` : '<p class="small mute">No finished attempts yet.</p>'}</section>`;
    const form = view.querySelector('#mockForm'), on = n => !!view.querySelector(`input[name=${n}]:checked`);
    const opts = () => ({ hideTimer: on('hide'), fullscreen: on('fs'), breakOn: on('brk') });
    const chosen = () => { const topic = val(form, 'topic'); return topic ? { topic, kind: config.subjectMock(topic, val(form, 'len') === 'long') } : null; };
    const subOpts = topic => Object.assign(opts(), { topic }, val(form, 'screen') === 'exam' ? { examDay: true } : {});
    const sync = () => {
      const c = chosen(), note = form.querySelector('#mockNote'); form.querySelector('[data-begin]').disabled = form.querySelector('[data-savesub]').disabled = !c;
      if (!c) { note.textContent = 'Import some questions first; then every subject that has them can be picked here.'; note.classList.add('warn'); return; }
      const m = M[c.kind], got = assemble.assembleMock({ questions: App.data.questions, stats: App.data.stats, settings: s, n: m.n, topic: c.topic }).items.length;
      note.textContent = got < m.n ? `${got} of ${m.n} questions ready${subs.find(t => t.code === c.topic).ready >= m.n ? ', because some chapters have too few' : ''}. You can still start: ${got} question${got === 1 ? '' : 's'} in ${util.fmtClock(got * config.PACE_SEC * 1000)}.` : `${m.n} questions in ${util.fmtClock(m.minutes * 60000)}, unseen ones first.`;
      note.classList.toggle('warn', got < m.n);
    };
    form.addEventListener('change', sync); sync();
    form.addEventListener('submit', e => { e.preventDefault(); const c = chosen(); if (c) App.startMock(c.kind, subOpts(c.topic)); });
    view.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mock) App.startMock(b.dataset.mock, opts());
      if (b.hasAttribute('data-examday')) App.startMock('full', { examDay: true, fullscreen: on('fs') });
      if (b.dataset.savemock) saveConfig(b.dataset.savemock, opts(), KIND[b.dataset.savemock]);
      if (b.hasAttribute('data-savesub')) { const c = chosen(); if (c) saveConfig(c.kind, subOpts(c.topic), mockTitle(c.kind, c.topic)); }
      if (b.dataset.fill) App.go('import', { module: b.dataset.fill });
      if (b.dataset.view) App.go('results', { id: b.dataset.view });
      if (b.dataset.retake) { const a = App.data.attempts.find(x => x.id === b.dataset.retake); if (a) App.retakeMissed(a); }
    });
    savedHandlers(view);
  };

  // ---------------------------------------------------------------- Mistake review view
  App.views.review = function (view) {
    const today = util.dayKey(), live = new Set(App.data.questions.filter(q => !q.reported).map(q => q.id));
    const stats = [...App.data.stats.values()].filter(x => live.has(x.id)), box = srs.boxCounts(stats, today), due = App.dueIds();
    const ahead = Array.from({ length: 7 }, (_, i) => { const d = util.addDays(today, i + 1); return { d, n: stats.filter(x => x.box && x.due === d).length }; });
    const dueMods = new Map(); for (const id of due) { const q = App.qById(id); if (q) dueMods.set(q.module, (dueMods.get(q.module) || 0) + 1); }
    view.innerHTML = `
      <div class="page-h"><h2>Mistake review</h2><p>Missed and guessed questions come back tomorrow, then after 3, 7 and 14 days while you keep getting them right.</p></div>
      <div class="cols">
        <section class="sheet"><span class="lbl">Due today</span><p class="big num">${due.length}</p>
          <div class="row">${seg('rn', [['10', '10'], ['20', '20'], ['all', 'All due']], due.length > 20 ? '20' : 'all')}</div>
          <div class="acts"><button class="go" data-start ${due.length ? '' : 'disabled'}>Start review</button></div>
          ${due.length ? '' : '<p class="note">Nothing due today. Missed and guessed questions from drills and mocks land here.</p>'}
          ${dueMods.size ? `<p class="small mute">Due by module: ${[...dueMods].map(([m, n]) => `<span class="chip">${esc(m)} · ${n}</span>`).join(' ')}</p>` : ''}</section>
        <section class="sheet"><h3>Leitner boxes</h3>
          <table class="wt"><thead><tr><th>Box</th><th>Comes back after</th><th class="r">Questions</th></tr></thead><tbody>
          ${config.LEITNER_DAYS.map((d, i) => `<tr><td>${i + 1}</td><td>${d} day${d === 1 ? '' : 's'}</td><td class="r">${box[i + 1] || 0}</td></tr>`).join('')}</tbody></table>
          <p class="small mute">Next 7 days: ${ahead.map(a => `${new Date(util.parseDay(a.d)).toLocaleDateString(undefined, { weekday: 'short' })} ${a.n}`).join(' · ')}</p></section>
      </div>`;
    view.addEventListener('click', e => {
      if (!e.target.closest('[data-start]')) return;
      const n = val(view, 'rn'), ids = n === 'all' ? due : due.slice(0, Number(n));
      const qs = ids.map(App.qById).filter(Boolean);
      if (!qs.length) return;
      App.newSession({ kind: 'review', title: `Mistake review · ${qs.length} due`, view: 'booklet', reveal: 'each', timed: false, parts: [{ from: 0, to: qs.length, totalMs: null }], questions: qs, config: {} });
    });
  };
})();
