/* App shell: data store, navigation, dialogs, toasts, clipboard, backups. All pasted or stored text is escaped before it becomes HTML. */
(function () {
  'use strict';
  const { util, config, db, srs, backup, samples } = window.CFA;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = util.esc;
  const api = window.api || null;

  const App = window.App = {
    $, $$, esc, api,
    data: { settings: null, questions: [], stats: new Map(), attempts: [], session: null },
    route: 'dashboard', params: {}, views: {}, info: { timeScale: 1 }, cleanup: null
  };

  // ---------------------------------------------------------------- store
  App.load = async function () {
    await db.open();
    const stored = await db.getKV('settings');
    App.data.settings = config.withDefaults(stored);
    if (!stored) await db.setKV('settings', App.data.settings);
    if (!(await db.getKV('seeded'))) { await db.putMany('questions', samples.list(Date.now())); await db.setKV('seeded', true); }
    App.data.questions = await db.getAll('questions');
    App.data.stats = new Map((await db.getAll('qstats')).map(s => [s.id, s]));
    App.data.attempts = (await db.getAll('attempts')).sort((a, b) => b.created - a.created);
    App.data.session = (await db.getKV('session')) || null;
    // Formulas tab: saved inputs, workbench and reconciler (formulaBench), and speed-drill results (formulaStats).
    App.data.fx = (await db.getKV('formulaBench')) || null;
    App.data.fxStats = (await db.getKV('formulaStats')) || {};
  };
  App.settings = () => App.data.settings;
  App.qById = id => App.data.questions.find(q => q.id === id);
  App.saveSettings = async function (patch) {
    Object.assign(App.data.settings, patch || {});
    await db.setKV('settings', App.data.settings);
    App.refreshBadges();
  };
  App.putQuestions = async function (list) {
    await db.putMany('questions', list);
    const map = new Map(App.data.questions.map(q => [q.id, q]));
    for (const q of list) map.set(q.id, q);
    App.data.questions = [...map.values()];
    App.refreshBadges();
  };
  /** Switch on the topics these questions belong to, so Home, drills and mocks can use them. Returns the names switched on. */
  App.switchOnFor = async function (list) {
    const want = App.offTopics(list); if (!want.length) return [];
    await App.saveSettings({ topics: App.data.settings.topics.map(t => want.includes(t.name) ? Object.assign({}, t, { active: true }) : t) });
    return want;
  };
  App.offTopics = list => { const has = new Set(list.map(q => q.topic)); return App.data.settings.topics.filter(t => !t.active && has.has(t.code)).map(t => t.name); };
  /** The question checks (core/quality.js), worked out again only after the questions or attempts changed. */
  let checks = null, checksOf = [];
  App.quality = function () {
    const now = [App.data.questions, App.data.attempts];
    if (!checks || checksOf[0] !== now[0] || checksOf[1] !== now[1]) { checks = window.CFA.quality.checkAll(...now); checksOf = now; }
    return checks;
  };
  App.deleteQuestions = async function (ids) {
    const set = new Set(ids), bad = new Set(App.data.questions.filter(q => q.reported && set.has(q.id)).map(q => q.id));
    // A reported question that is deleted stays reported in old attempts, or its wrong key would count in readiness again.
    const touched = bad.size ? App.data.attempts.filter(a => (a.items || []).some(it => bad.has(it.qid) && !it.q.reported)) : [];
    for (const a of touched) for (const it of a.items) if (bad.has(it.qid)) it.q.reported = true;
    if (touched.length) await db.putMany('attempts', touched);
    await db.delMany('questions', ids);
    App.data.questions = App.data.questions.filter(q => !set.has(q.id));
    App.refreshBadges();
  };
  /** Apply a finished attempt to per-question stats and spaced repetition, then store it. */
  App.recordAttempt = async function (att) {
    const today = util.dayKey(), mode = att.kind === 'review' ? 'review' : att.kind, changed = [];
    for (const it of att.items) {
      if (!it.ans && !it.why) continue;
      let s = App.data.stats.get(it.qid);
      if (it.ans) s = srs.applyAnswer(s, { id: it.qid, correct: it.ans === it.q.ans, conf: it.conf, mode, today, now: it.at || Date.now() });
      if (it.why) s = srs.applyWhy(s, it.qid, null, it.why);
      App.data.stats.set(it.qid, s); changed.push(s);
    }
    if (changed.length) await db.putMany('qstats', changed);
    await db.put('attempts', att);
    App.data.attempts = [att, ...App.data.attempts.filter(a => a.id !== att.id)];
    App.refreshBadges();
  };
  /**
   * Tag (or untag) why a miss in a finished attempt happened. Pressing the current tag again clears it.
   * Updates the attempt and the question's tag counts. Returns the new tag, or null.
   */
  App.tagMiss = async function (attemptId, idx, why) {
    const att = App.data.attempts.find(a => a.id === attemptId), it = att && att.items[idx];
    if (!it || it.ans === it.q.ans) return null;
    const from = it.why || null, to = why && why !== from ? why : null;
    if (to) it.why = to; else delete it.why;
    const st = srs.applyWhy(App.data.stats.get(it.qid), it.qid, from, to);
    App.data.stats.set(it.qid, st);
    await db.put('attempts', att);
    await db.put('qstats', st);
    return to;
  };
  App.saveSession = async function (s) { App.data.session = s; await db.setKV('session', s); };
  App.clearSession = async function () { App.data.session = null; await db.delKV('session'); App.setMockRunning(false); };
  App.dueIds = function () {
    const live = new Set(App.data.questions.filter(q => !q.reported).map(q => q.id));
    return srs.dueIds([...App.data.stats.values()].filter(s => live.has(s.id)), util.dayKey());
  };

  // ---------------------------------------------------------------- backups
  App.backupNow = async function (reason) {
    const data = await db.exportAll();
    const json = JSON.stringify(backup.make(data, reason));
    if (!api) { App._lastBackup = json; return { ok: true, name: 'memory' }; }
    const r = await api.writeBackup(json, reason);
    return r;
  };
  App.dailyBackup = async function () {
    const today = util.dayKey();
    if (App.data.settings.lastBackupDay === today) return;
    try { const r = await App.backupNow('daily'); if (r && r.ok) await App.saveSettings({ lastBackupDay: today }); } catch (e) { console.error(e); }
  };
  App.restoreData = async function (data) {
    await db.replaceAll(data);
    await App.load();
    App.applyTheme(App.data.settings.theme);
    App.syncReminder();
    App.refreshBadges();
  };

  // ---------------------------------------------------------------- shell
  App.refreshBadges = function () {
    const n = App.dueIds().length, b = $('#dueBadge');
    if (b) { b.textContent = n; b.hidden = !n; }
    const se = $('#sideExam'), st = App.data && App.data.settings;
    if (se && st && st.examDate) {
      const left = Math.max(0, util.daysBetween(util.dayKey(), st.examDate));
      se.innerHTML = `<b class="num">${left}</b><span>day${left === 1 ? '' : 's'} to the exam</span>`; se.hidden = false;
    }
    if (api) api.setDueCount(n);
  };
  App.applyTheme = function (t) {
    const root = document.documentElement, accent = App.data && App.data.settings ? App.data.settings.accent : '';
    if (t === 'light' || t === 'dark') root.dataset.theme = t; else delete root.dataset.theme;
    if (accent && accent !== 'coral') root.dataset.accent = accent; else delete root.dataset.accent;
    try { localStorage.setItem('look', JSON.stringify({ theme: root.dataset.theme || '', accent: root.dataset.accent || '' })); } catch (e) { /* only a hint for look.js */ }
    if (api) api.setTheme(t || 'auto');
  };
  App.syncReminder = function () { if (api) api.setReminder(App.data.settings.reminder); };
  App.setMockRunning = function (on) { document.body.classList.toggle('exam', !!on); if (api) api.setMockRunning(!!on); };

  App.go = function (route, params) {
    if (App.cleanup) { try { App.cleanup(); } catch (e) { console.error(e); } App.cleanup = null; }
    App.route = route; App.params = params || {};
    document.body.dataset.route = route;
    $$('.tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.route === route ? 'page' : 'false'));
    if (App.data && App.data.settings) App.refreshBadges();
    // A fresh container per screen, so event listeners never pile up across screens.
    const old = $('#view'), view = old.cloneNode(false);
    old.replaceWith(view);
    window.scrollTo(0, 0);
    const fn = App.views[route];
    if (!fn) { view.innerHTML = '<p>Unknown screen.</p>'; return; }
    Promise.resolve(fn(view, App.params)).then(() => App.applyWidths(view)).catch(e => { console.error(e); view.innerHTML = `<div class="sheet"><h3>Something went wrong</h3><p class="mute">${esc(e && e.message || e)}</p></div>`; });
  };

  /** Bar widths come from data-w (percent) so no inline style attributes are needed under the CSP. */
  App.applyWidths = function (root) {
    $$('[data-w]', root || document).forEach(el => { el.style.width = Math.max(0, Math.min(100, Number(el.dataset.w) || 0)) + '%'; });
    $$('[data-l]', root || document).forEach(el => { el.style.left = Math.max(0, Math.min(100, Number(el.dataset.l) || 0)) + '%'; });
  };

  App.toast = function (msg, err) {
    const t = document.createElement('div'); t.textContent = msg; if (err) t.className = 'err';
    $('#toast').append(t); setTimeout(() => t.remove(), err ? 6000 : 3200);
  };
  App.copy = async function (text, label) {
    try { if (api) await api.copy(text); else await navigator.clipboard.writeText(text); App.toast(label || 'Copied to the clipboard'); return true; }
    catch (e) { App.toast('Copy was blocked', true); return false; }
  };

  /** Modal built from escaped HTML. Resolves with the clicked button's value, or null on cancel. */
  App.dialog = function (o) {
    const d = $('#dlg');
    d.innerHTML = `<form method="dialog"><div class="dh"><h3>${esc(o.title)}</h3></div><div class="db">${o.body || ''}</div><div class="df">${(o.buttons || [{ label: 'OK', value: 'ok', cls: 'solid' }]).map(b => `<button class="btn ${b.cls || ''}" value="${esc(b.value)}" ${b.disabled ? 'disabled' : ''}>${esc(b.label)}</button>`).join('')}</div></form>`;
    return new Promise(res => {
      const form = $('form', d);
      form.addEventListener('submit', e => {
        e.preventDefault();
        const v = e.submitter ? e.submitter.value : null;
        if (o.validate && v && v !== 'cancel') { const err = o.validate(v, d); if (err) { App.toast(err, true); return; } }
        const out = o.collect && v && v !== 'cancel' ? o.collect(v, d) : v;
        d.close(); res(v === 'cancel' ? null : out);
      });
      d.addEventListener('cancel', () => res(null), { once: true });
      d.showModal();
      if (o.onOpen) o.onOpen(d);
    });
  };
  App.confirm = async function (title, body, okLabel, danger) {
    const v = await App.dialog({ title, body: `<p>${esc(body)}</p>`, buttons: [{ label: 'Cancel', value: 'cancel', cls: 'ghost' }, { label: okLabel || 'OK', value: 'ok', cls: danger ? 'warn solid' : 'solid' }] });
    return v === 'ok';
  };

  App.moduleLabel = function (code) { const m = config.moduleIndex(App.data.settings.tree).get(code); return m ? `${m.code} ${m.name}` : code; };
  /** Module menu: subject by subject; a subject with several chapters gets one group per chapter. */
  App.moduleOptions = function (selected, opts) {
    opts = opts || {};
    return (opts.blank ? `<option value="">${esc(opts.blank)}</option>` : '') + config.subjects(App.data.settings).flatMap(t => t.chapters.map(c => ({ t, c }))).map(({ t, c }) => `<optgroup label="${esc(t.chapters.length > 1 ? `${t.name}: ${c.code} ${c.name}` : t.name)}">${c.modules.map(m => `<option value="${esc(m.code)}" ${m.code === selected ? 'selected' : ''}>${esc(m.code + ' ' + m.name)}</option>`).join('')}</optgroup>`).join('');
  };
  /** Subject filter menu: every subject, and the chapters inside those with several. Values: "topic:QM" or a chapter code. */
  App.subjectOptions = function (selected) {
    const opt = (v, label) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(label)}</option>`;
    return config.subjects(App.data.settings).filter(t => t.chapters.length).map(t => t.chapters.length === 1 ? opt('topic:' + t.code, t.name)
      : `<optgroup label="${esc(t.name)}">${opt('topic:' + t.code, 'All of ' + t.name)}${t.chapters.map(c => opt(c.code, c.code + ' ' + c.name)).join('')}</optgroup>`).join('');
  };
  /** Module codes behind a subject filter value. */
  App.subjectModules = function (value) {
    const tree = App.data.settings.tree;
    return new Set((value.startsWith('topic:') ? tree.filter(c => c.topic === value.slice(6)) : tree.filter(c => c.code === value)).flatMap(c => c.modules.map(m => m.code)));
  };
  App.status = function (q) {
    const s = App.data.stats.get(q.id), out = [];
    if (!s || !s.seen) out.push('unseen'); else { out.push(s.last); if (s.lastConf === 'guess') out.push('guessed'); }
    if (q.flagged) out.push('flagged'); if (q.reported) out.push('reported');
    return out;
  };
})();
