/* Running sessions. Booklet view for drills and review (answers as you go or at the end, pause allowed);
   exam view for mocks (one question per screen, navigator, flags, countdown with pace, warnings, auto-submit, break).
   The plainer exam-day view is in examday.js.
   State is saved after every answer and every few seconds, so a session resumes after the app is closed. */
(function () {
  'use strict';
  const { util, config, timer, prompt } = window.CFA;
  const App = window.App, R = App.R, esc = util.esc, L3 = ['A', 'B', 'C'];

  // Session clock. CFA_TIME_SCALE (testing only) makes time pass faster; 1 in normal use.
  const T0 = Date.now();
  const clock = () => T0 + (Date.now() - T0) * (App.info.timeScale || 1);
  App.clock = clock;

  const snapshot = q => util.clone({ id: q.id, topic: q.topic, module: q.module, los: q.los, diff: q.diff, q: q.q, A: q.A, B: q.B, C: q.C, ans: q.ans, why: q.why, wrong: q.wrong, keys: q.keys, formulas: q.formulas });

  App.newSession = async function (o) {
    const old = App.data.session;
    if (old && !old.done) {
      const ok = await App.confirm('Replace the open session?', `"${old.title}" is still open. Starting this one discards it, and its answers are not saved to your history.`, 'Discard and start', true);
      if (!ok) return;
    }
    const s = {
      id: util.uid(), kind: o.kind, title: o.title, created: Date.now(), view: o.view, reveal: o.reveal || 'each', timed: !!o.timed,
      parts: o.parts.map(p => ({ from: p.from, to: p.to, totalMs: p.totalMs || null, remainingMs: p.totalMs || null, elapsedMs: 0 })),
      part: 0, stage: o.stage || 'run', breakRemainingMs: null, paused: false, idx: 0, done: false, autoSubmitted: false,
      hideTimer: !!o.hideTimer, fullscreen: !!o.fullscreen, config: o.config || {},
      items: o.questions.map(q => ({ qid: q.id, q: snapshot(q), ans: null, first: null, changes: 0, conf: null, timeMs: 0, flagged: false, at: null, checked: false, struck: [] }))
    };
    await App.saveSession(s);
    App.go('session');
  };
  App.resumeSession = function () { if (App.data.session && !App.data.session.done) App.go('session'); };

  App.views.session = function (view) {
    const s = App.data.session;
    if (!s || s.done) { App.go('dashboard'); return; }
    const ctl = s.view !== 'exam' ? bookletView(view, s) : s.config && s.config.examDay ? App.examDayView(view, s, { clock, makeClock, setAnswer, toggleStrike, finish }) : examView(view, s);
    App.cleanup = ctl.stop;
  };

  // ---------------------------------------------------------------- shared
  /** Counts down for timed parts (via the tested countdown), counts up otherwise. */
  function makeClock(s, h) {
    const part = () => s.parts[s.part];
    let cd = null, iv = null, last = 0;
    return {
      start() {
        if (cd || iv) return;
        const p = part();
        if (s.timed && p.totalMs) {
          if (p.remainingMs <= 0) { setTimeout(() => h.onExpire && h.onExpire(), 0); return; }
          cd = timer.createCountdown({
            totalMs: p.totalMs, remainingMs: p.remainingMs, now: clock,
            onTick: rem => { p.remainingMs = rem; p.elapsedMs = p.totalMs - rem; if (h.onTick) h.onTick(); },
            onWarn: m => h.onWarn && h.onWarn(m),
            onExpire: () => { cd = null; if (h.onExpire) h.onExpire(); }
          });
          cd.start();
        } else {
          last = clock();
          iv = setInterval(() => { const n = clock(); p.elapsedMs += n - last; last = n; if (h.onTick) h.onTick(); }, 500);
        }
      },
      stop() {
        const p = part();
        if (cd) { cd.stop(); p.remainingMs = cd.remaining(); p.elapsedMs = p.totalMs - p.remainingMs; cd = null; }
        if (iv) { clearInterval(iv); iv = null; p.elapsedMs += clock() - last; }
      },
      running: () => !!(cd || iv)
    };
  }

  function setAnswer(s, i, L) {
    const it = s.items[i]; if (!it || !L3.includes(L)) return false;
    if (it.ans === L) return false;
    if (!it.first) it.first = L; else it.changes++;
    it.ans = L; it.at = Date.now();
    if (it.struck && it.struck.includes(L)) it.struck = it.struck.filter(x => x !== L);
    return true;
  }

  /** Strike out an option, or bring it back. Choosing a struck option also brings it back (setAnswer). */
  function toggleStrike(s, i, L) {
    const it = s.items[i]; if (!it || !L3.includes(L)) return false;
    const set = new Set(it.struck || []);
    if (set.has(L)) set.delete(L); else set.add(L);
    it.struck = L3.filter(x => set.has(x));
    return true;
  }

  function warnbar(m) {
    const d = document.createElement('div'); d.className = 'warnbar'; d.setAttribute('role', 'alert');
    d.textContent = `${m} minute${m === 1 ? '' : 's'} left`; document.body.append(d); setTimeout(() => d.remove(), 6000);
  }

  function isTyping(e) { const t = e.target; return t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['radio', 'checkbox'].includes(t.type)) || t.isContentEditable); }

  async function finish(s) {
    if (s.done) return;
    s.done = true;
    const sum = k => s.parts.reduce((a, p) => a + (p[k] || 0), 0);
    const att = {
      id: s.id, kind: s.kind, title: s.title, created: s.created, finished: Date.now(), timed: s.timed,
      timeLimitMs: s.timed ? sum('totalMs') : null, timeUsedMs: Math.round(sum('elapsedMs')), autoSubmitted: s.autoSubmitted, config: s.config,
      items: s.items.map(it => Object.assign({ qid: it.qid, q: it.q, ans: it.ans, first: it.first, changes: it.changes, conf: it.conf, timeMs: Math.round(it.timeMs), flagged: it.flagged, at: it.at }, it.why && it.ans !== it.q.ans ? { why: it.why } : {}))
    };
    await App.recordAttempt(att);
    await App.clearSession();
    if (App.api && s.view === 'exam') App.api.setFullScreen(false);
    App.go('results', { id: att.id });
  }

  // ---------------------------------------------------------------- booklet (drills, review)
  function bookletView(view, s) {
    App.setMockRunning(false);
    const each = s.reveal === 'each', p = s.parts[0], n = s.items.length;
    let lastMark = clock(), lastSave = Date.now();
    const clk = makeClock(s, { onTick: tick, onWarn: warnbar, onExpire: expire });
    const done = it => each ? it.checked : !!it.ans;
    const optsFor = i => ({ idx: i, n: i + 1, reveal: each && s.items[i].checked, lock: false, confMode: each ? 'check' : 'tag', tools: true, tag: true, strike: true });
    const canStrike = i => !!s.items[i] && !(each && s.items[i].checked);

    function clockText() {
      if (s.timed && p.totalMs) return util.fmtClock(p.remainingMs);
      return util.fmtClock(p.elapsedMs);
    }
    function meta() {
      const answered = s.items.filter(it => it.ans).length, right = s.items.filter(it => it.checked && it.ans === it.q.ans).length;
      let pace = '';
      if (s.timed && p.totalMs) { const pc = timer.pace(p.totalMs, p.remainingMs, answered, n); pace = `<span class="${pc.diff < 0 ? 'warn-t' : ''}">${esc(pc.text)}</span>`; }
      return `<span>${answered}/${n} answered</span>${each ? `<span>${right} right</span>` : ''}<span class="clock ${s.timed && p.remainingMs < 120000 ? 'low' : ''}" id="bclock">${clockText()}</span>${pace}`;
    }
    function render() {
      view.innerHTML = `<div class="bar"><h2>${esc(s.title)}</h2><div class="meta" id="bmeta">${meta()}</div>
        <div class="acts"><button class="btn sm" data-pause>${s.paused ? 'Resume' : 'Pause'}</button><button class="btn sm ghost" data-copy>Copy booklet</button><button class="btn sm ghost" data-leave>Save and leave</button><button class="btn sm solid" data-finish>Finish</button></div></div>
        ${s.paused ? `<div class="breakbox"><span class="lbl">Paused</span><h2>The clock is stopped</h2><p class="mute">Questions are hidden while paused. Your answers are saved.</p><button class="go" data-pause>Resume</button></div>`
        : `<div id="paper">${s.items.map((it, i) => R.qCard(it, optsFor(i))).join('')}</div>
        <div class="acts foot"><button class="go" data-finish>${each ? 'Finish' : 'Submit and see answers'}</button><span class="small mute">Keys: A/B/C answer the next question, Shift+A/B/C strikes an option out, 1/2/3 mark how sure you are.</span></div>`}`;
    }
    function rerender(i) {
      const el = view.querySelector('#q' + i); if (el) el.outerHTML = R.qCard(s.items[i], optsFor(i));
      const m = view.querySelector('#bmeta'); if (m) m.innerHTML = meta();
    }
    function tick() {
      const c = view.querySelector('#bclock'); if (c) { c.textContent = clockText(); c.classList.toggle('low', !!(s.timed && p.remainingMs < 120000)); }
      if (Date.now() - lastSave > 5000) { lastSave = Date.now(); App.saveSession(s); }
    }
    function answer(i, L) {
      const it = s.items[i]; if (!it || (each && it.checked)) return;
      const firstTime = !it.ans;
      if (!setAnswer(s, i, L)) return;
      if (firstTime) { const now = clock(); it.timeMs += now - lastMark; lastMark = now; }
      s.idx = i; rerender(i); App.saveSession(s);
    }
    function check(i, conf) {
      const it = s.items[i]; if (!it || !it.ans) return;
      if (conf) it.conf = conf;
      if (each) it.checked = true;
      s.idx = i; rerender(i); App.saveSession(s);
      if (each && s.items.every(x => x.checked)) App.toast('All done. Press Finish to see your breakdown.');
    }
    async function expire() {
      s.autoSubmitted = true; App.toast('Time is up. Your answers were submitted.');
      finish(s);
    }
    function pause(on) {
      if (on) { clk.stop(); s.paused = true; } else { s.paused = false; lastMark = clock(); clk.start(); }
      App.saveSession(s); render();
    }
    async function tryFinish() {
      const blank = s.items.filter(it => !it.ans).length;
      if (blank && !(await App.confirm('Finish now?', `${blank} question${blank === 1 ? ' is' : 's are'} unanswered and will score zero.`, 'Finish'))) return;
      clk.stop(); finish(s);
    }

    render();
    if (!s.paused) clk.start();

    view.addEventListener('change', e => {
      const r = e.target.closest('input[type=radio][data-i]'); if (r) answer(Number(r.dataset.i), r.value);
    });
    function strike(i, L) { if (!canStrike(i) || !toggleStrike(s, i, L)) return; rerender(i); App.saveSession(s); }
    function tagWhy(i, why) {
      const it = s.items[i]; if (!it || !it.checked || it.ans === it.q.ans) return;
      if (it.why === why) delete it.why; else it.why = why;
      rerender(i); App.saveSession(s);
    }
    view.addEventListener('contextmenu', e => {
      const lab = e.target.closest('label.opt[data-opt]'); if (!lab) return;
      e.preventDefault(); strike(Number(lab.dataset.i), lab.dataset.opt);
    });
    view.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.strike) { e.preventDefault(); return strike(Number(b.dataset.i), b.dataset.strike); }
      if (b.dataset.why) return tagWhy(Number(b.dataset.i), b.dataset.why);
      if (b.dataset.conf) return check(Number(b.dataset.i), b.dataset.conf);
      if (b.dataset.check != null) return check(Number(b.dataset.check), null);
      if (b.hasAttribute('data-pause')) return pause(!s.paused);
      if (b.hasAttribute('data-finish')) return tryFinish();
      if (b.hasAttribute('data-copy')) return App.copy(prompt.booklet(s.title, s.items), 'Booklet copied, with answers at the end');
      if (b.hasAttribute('data-leave')) { clk.stop(); await App.saveSession(s); App.go('dashboard'); }
    });
    R.bindTools(view, () => s.items, rerender);

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e) || document.querySelector('#dlg[open]') || s.paused) return;
      const k = e.key.toUpperCase();
      if (L3.includes(k)) {
        const i = s.items.findIndex(it => !done(it) && !(each && it.ans)); if (i < 0) return;
        e.preventDefault();
        if (e.shiftKey) strike(i, k); else answer(i, k);
        const el = view.querySelector('#q' + i); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      } else if (['1', '2', '3'].includes(e.key)) {
        const it = s.items[s.idx]; if (!it || !it.ans || (each && it.checked)) return;
        e.preventDefault(); check(s.idx, ['sure', 'unsure', 'guess'][Number(e.key) - 1]);
      }
    }
    const onHide = () => { if (document.hidden) App.saveSession(s); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    return { stop() { clk.stop(); document.querySelectorAll('.warnbar').forEach(w => w.remove()); document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onHide); if (!s.done && App.data.session && App.data.session.id === s.id) App.saveSession(s); } };
  }

  // ---------------------------------------------------------------- exam view (mocks)
  function examView(view, s) {
    App.setMockRunning(true);
    if (App.api && s.fullscreen) App.api.setFullScreen(true);
    let activeSince = null, lastSave = Date.now(), brk = null, ending = false;
    const clk = makeClock(s, { onTick: tick, onWarn: warnbar, onExpire: expire });
    const part = () => s.parts[s.part], last = () => s.part === s.parts.length - 1;
    const inPart = () => s.items.slice(part().from, part().to);

    function enter(i) { leave(); s.idx = Math.max(part().from, Math.min(part().to - 1, i)); activeSince = clock(); }
    function leave() { if (activeSince != null && s.items[s.idx]) s.items[s.idx].timeMs += clock() - activeSince; activeSince = null; }

    function clockBits() {
      const p = part(), its = inPart(), answered = its.filter(it => it.ans).length, pc = timer.pace(p.totalMs, p.remainingMs, answered, its.length);
      return { c: util.fmtClock(p.remainingMs), low: p.remainingMs <= 5 * 60000, pace: pc.text, behind: pc.diff < 0 };
    }
    function grid() {
      const p = part();
      return `<div class="navgrid">${s.items.slice(p.from, p.to).map((it, k) => { const i = p.from + k; return `<button type="button" class="${it.ans ? 'ans' : ''} ${it.flagged ? 'flag' : ''} ${i === s.idx && s.stage === 'run' ? 'cur' : ''}" data-jump="${i}" aria-label="Question ${k + 1}${it.ans ? ', answered' : ', unanswered'}${it.flagged ? ', flagged' : ''}">${k + 1}</button>`; }).join('')}</div>
        <div class="legend"><span><i class="a"></i>Answered</span><span><i></i>Unanswered</span><span><i class="f"></i>Flagged</span></div>`;
    }
    function bar(sub) {
      const cb = clockBits();
      return `<div class="xbar"><div class="t">${esc(s.title)}<small>${sub}</small></div>
        <div class="acts"><button type="button" class="btn sm ghost" data-fs>Full screen</button><button type="button" class="btn sm ghost" data-hide>${s.hideTimer ? 'Show timer' : 'Hide timer'}</button></div>
        <div class="xclock" ${s.hideTimer ? 'hidden' : ''}><span class="c ${cb.low ? 'low' : ''}" id="xc">${cb.c}</span><span class="p ${cb.behind ? 'behind' : ''}" id="xp">${esc(cb.pace)}</span></div></div>`;
    }
    function render() {
      if (s.stage === 'break') return renderBreak();
      if (s.stage === 'review') return renderReview();
      const p = part(), i = s.idx, it = s.items[i], k = i - p.from, total = p.to - p.from;
      const sub = `Question ${k + 1} of ${total}${s.parts.length > 1 ? ` · Session ${s.part + 1} of ${s.parts.length}` : ''}`;
      const answered = inPart().filter(x => x.ans).length;
      view.innerHTML = `<div class="exam-wrap">${bar(sub)}
        <div class="xbody"><div class="xq">${R.qCard(it, { idx: i, n: k + 1, reveal: false, lock: false, confMode: 'tag', strike: true })}
          <div class="acts"><button type="button" class="btn sm ${it.flagged ? 'warn solid' : 'warn'}" data-flag aria-pressed="${it.flagged}">${it.flagged ? 'Flagged for review' : 'Flag for review'}</button></div></div>
          <aside class="xnav"><h3>Navigator</h3><p class="small mute">${answered} of ${total} answered</p>${grid()}
            <div class="acts foot"><button type="button" class="btn solid" data-review>Review and end${s.parts.length > 1 ? ' session' : ''}</button></div></aside></div>
        <div class="xfoot"><button type="button" class="btn" data-prev ${k === 0 ? 'disabled' : ''}>← Previous</button>
          <span class="hint"><kbd>A</kbd><kbd>B</kbd><kbd>C</kbd> answer · <kbd>Shift</kbd>+letter strike out · <kbd>F</kbd> flag · <kbd>←</kbd><kbd>→</kbd> move · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> how sure</span>
          <button type="button" class="btn solid" data-next>${k === total - 1 ? 'Review →' : 'Next →'}</button></div></div>`;
    }
    function renderReview() {
      const its = inPart(), answered = its.filter(x => x.ans).length, blank = its.length - answered, flagged = its.filter(x => x.flagged).length;
      view.innerHTML = `<div class="exam-wrap">${bar(s.parts.length > 1 ? `Session ${s.part + 1} of ${s.parts.length} · review` : 'Review')}
        <div class="review"><div class="page-h"><h2>Review before you end${s.parts.length > 1 ? ` session ${s.part + 1}` : ''}</h2></div>
          <div class="counts"><div class="num">${answered}<small>answered</small></div><div class="num ${blank ? 'warn-t' : ''}">${blank}<small>unanswered</small></div><div class="num">${flagged}<small>flagged</small></div></div>
          <p><b>Unanswered questions score zero.</b> There is no penalty for guessing, so answer every question before you end.</p>
          ${grid()}
          <div class="acts foot"><button type="button" class="btn" data-back>Return to questions</button>
            ${blank ? '<button type="button" class="btn" data-firstblank>First unanswered</button>' : ''}${flagged ? '<button type="button" class="btn" data-firstflag>First flagged</button>' : ''}
            <button type="button" class="btn warn solid" data-end>${last() ? 'End and submit' : `End session ${s.part + 1}`}</button></div>
          ${last() ? '' : '<p class="note">After you end this session you cannot return to its questions.</p>'}</div></div>`;
    }
    function renderBreak() {
      const M = config.MOCKS.full;
      if (s.breakRemainingMs == null) s.breakRemainingMs = M.breakMinutes * 60000;
      view.innerHTML = `<div class="breakbox"><span class="lbl">Optional break</span><h2>Session ${s.part} is done</h2>
        <div class="c" id="brc">${util.fmtClock(s.breakRemainingMs)}</div>
        <p>Session ${s.part + 1} starts when you are ready, or automatically when the break timer runs out.</p>
        <button type="button" class="go" data-nextpart>Start session ${s.part + 1}</button></div>`;
      if (brk) brk.stop();
      brk = timer.createCountdown({
        totalMs: M.breakMinutes * 60000, remainingMs: s.breakRemainingMs, now: clock,
        onTick: rem => { s.breakRemainingMs = rem; const c = view.querySelector('#brc'); if (c) c.textContent = util.fmtClock(rem); if (Date.now() - lastSave > 5000) { lastSave = Date.now(); App.saveSession(s); } },
        onExpire: () => startPart()
      });
      brk.start();
    }
    function startPart() {
      if (brk) { brk.stop(); brk = null; }
      s.stage = 'run'; s.breakRemainingMs = null;
      enter(part().from); App.saveSession(s); render(); clk.start();
    }
    function tick() {
      const cb = clockBits(), c = view.querySelector('#xc'), pp = view.querySelector('#xp');
      if (c) { c.textContent = cb.c; c.classList.toggle('low', cb.low); }
      if (pp) { pp.textContent = cb.pace; pp.classList.toggle('behind', cb.behind); }
      if (Date.now() - lastSave > 5000) { lastSave = Date.now(); App.saveSession(s); }
    }
    function endPart(auto) {
      if (ending) return; ending = true;
      leave(); clk.stop();
      if (last()) { if (auto) s.autoSubmitted = true; finish(s); return; }
      s.part++; s.idx = part().from;
      s.stage = s.config.breakOn === false ? 'run' : 'break';
      App.saveSession(s); ending = false;
      if (s.stage === 'run') startPart(); else render();
    }
    function expire() {
      App.toast(last() ? 'Time is up. Your answers were submitted.' : `Time is up for session ${s.part + 1}.`, true);
      endPart(true);
    }
    function go(i) { enter(i); s.stage = 'run'; render(); App.saveSession(s); }
    function answer(L) { if (setAnswer(s, s.idx, L)) { App.saveSession(s); render(); } }
    function conf(c) { const it = s.items[s.idx]; if (!it.ans) return; it.conf = it.conf === c ? null : c; App.saveSession(s); render(); }
    function flag() { const it = s.items[s.idx]; it.flagged = !it.flagged; App.saveSession(s); render(); }
    function strike(L) { if (s.stage === 'run' && toggleStrike(s, s.idx, L)) { App.saveSession(s); render(); } }
    function toReview() { leave(); s.stage = 'review'; App.saveSession(s); render(); }

    // start or resume
    if (s.stage === 'break') render();
    else { if (s.stage === 'run') enter(s.idx || part().from); render(); clk.start(); }

    view.addEventListener('change', e => { const r = e.target.closest('input[type=radio][data-i]'); if (r && s.stage === 'run') answer(r.value); });
    view.addEventListener('contextmenu', e => { const lab = e.target.closest('label.opt[data-opt]'); if (!lab) return; e.preventDefault(); strike(lab.dataset.opt); });
    view.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.strike) { e.preventDefault(); return strike(b.dataset.strike); }
      if (b.dataset.jump) return go(Number(b.dataset.jump));
      if (b.dataset.conf) return conf(b.dataset.conf);
      if (b.hasAttribute('data-flag')) return flag();
      if (b.hasAttribute('data-prev')) return go(s.idx - 1);
      if (b.hasAttribute('data-next')) return s.idx >= part().to - 1 ? toReview() : go(s.idx + 1);
      if (b.hasAttribute('data-review')) return toReview();
      if (b.hasAttribute('data-back')) return go(s.idx);
      if (b.hasAttribute('data-firstblank')) return go(part().from + inPart().findIndex(x => !x.ans));
      if (b.hasAttribute('data-firstflag')) return go(part().from + inPart().findIndex(x => x.flagged));
      if (b.hasAttribute('data-end')) return endPart(false);
      if (b.hasAttribute('data-nextpart')) return startPart();
      if (b.hasAttribute('data-hide')) { s.hideTimer = !s.hideTimer; App.saveSession(s); render(); return; }
      if (b.hasAttribute('data-fs')) { if (App.api) App.api.toggleFullScreen(); else if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }
    });

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e) || document.querySelector('#dlg[open]')) return;
      if (e.key === 'Escape') { e.preventDefault(); return; }
      if (s.stage !== 'run') return;
      const k = e.key.toUpperCase();
      if (L3.includes(k)) { e.preventDefault(); if (e.shiftKey) strike(k); else answer(k); }
      else if (k === 'F') { e.preventDefault(); flag(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); if (s.idx > part().from) go(s.idx - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); if (s.idx < part().to - 1) go(s.idx + 1); else toReview(); }
      else if (['1', '2', '3'].includes(e.key)) { e.preventDefault(); conf(['sure', 'unsure', 'guess'][Number(e.key) - 1]); }
    }
    const onHide = () => { if (document.hidden) App.saveSession(s); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    return {
      stop() {
        leave(); clk.stop(); if (brk) { brk.stop(); brk = null; }
        document.querySelectorAll('.warnbar').forEach(w => w.remove());
        document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onHide);
        App.setMockRunning(false);
        if (!s.done && App.data.session && App.data.session.id === s.id) App.saveSession(s);
      }
    };
  }
})();
