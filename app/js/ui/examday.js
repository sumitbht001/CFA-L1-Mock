/* Exam-day mode: a mock that behaves like the test centre. An introduction first (not timed), then a plain screen with a clock,
   one question at a time, a flag, right-click cross-out, a highlighter and a question list with filters. The tools follow published
   descriptions of the exam software; the design is our own. No subject or learning outcome, no pace, no confidence buttons, no
   shortcut keys. A finished session is
   closed for good. It is an ordinary mock underneath (config.examDay), so results, resume and backups work as for any mock. */
(function () {
  'use strict';
  const { util, config, timer, marks } = window.CFA;
  const App = window.App, esc = util.esc, L3 = ['A', 'B', 'C'];
  const ICON = {
    list: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z"/></svg>',
    flag: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 18V2.5M5 3h10.5l-2.6 3.8 2.6 3.7H5"/></svg>',
    pen: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12.5 3 4.5 4.5-8 8H4.5V11zM3 18.2h14"/></svg>'
  };
  const FILTERS = [['all', 'All'], ['blank', 'Unanswered'], ['done', 'Answered'], ['flag', 'Flagged']];
  const passes = (it, f) => f === 'blank' ? !it.ans : f === 'done' ? !!it.ans : f === 'flag' ? it.flagged : true;

  App.examDayView = function (view, s, kit) {
    const { clock, makeClock, setAnswer, toggleStrike, finish } = kit;
    App.setMockRunning(true); document.body.classList.add('examday');
    if (App.api && s.fullscreen) App.api.setFullScreen(true);
    let activeSince = null, started = 0, lastSave = Date.now(), brk = null, ending = false, listOpen = false, filter = 'all', shown = null;
    const clk = makeClock(s, { onTick: tick, onExpire: () => endPart(true) });
    const part = () => s.parts[s.part], two = s.parts.length > 1, last = () => s.part === s.parts.length - 1;
    const inPart = () => s.items.slice(part().from, part().to), count = f => inPart().filter(it => passes(it, f)).length;
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, name = i => two ? `session ${i + 1}` : 'the mock';
    const save = () => App.saveSession(s);

    function leave() { if (activeSince != null && s.items[s.idx]) s.items[s.idx].timeMs += clock() - activeSince; activeSince = null; }
    function enter(i) { leave(); s.idx = Math.max(part().from, Math.min(part().to - 1, i)); activeSince = clock(); }

    // ---------------------------------------------------------------- screens
    const low = () => part().remainingMs <= 5 * 60000;
    const top = (sub, extra) => `<header class="xd-top"><div><b>${esc(s.title)}</b><small>${sub}</small></div>${extra || ''}</header>`;
    function render() {
      shown = null;
      if (s.stage === 'intro') return renderIntro();
      if (s.stage === 'break') return renderBreak();
      const p = part(), i = s.idx, it = s.items[i], k = i - p.from, total = p.to - p.from, q = it.q, hl = it.hl || {}, struck = new Set(it.struck || []);
      const old = view.querySelector('.xd-body'), keep = old && old.dataset.i === String(i) ? old.scrollTop : 0;
      view.innerHTML = `<div class="xd">${top(`${two ? `Session ${s.part + 1} of ${s.parts.length} · ` : ''}Question ${k + 1} of ${total}`,
        `<div class="xd-time ${low() ? 'low' : ''}" id="xdc" role="timer"><span>Time left</span><b class="num">${util.fmtClock(p.remainingMs)}</b></div><button type="button" class="xd-btn" data-finish>Finish ${two ? `session ${s.part + 1}` : ''}</button>`)}
        <div class="xd-body" data-i="${i}"><section class="xd-q">
          <div class="xd-qh"><h2>Question ${k + 1}</h2><button type="button" class="xd-btn xd-flag" data-flag aria-pressed="${it.flagged}">${ICON.flag}${it.flagged ? 'Flagged' : 'Flag'}</button></div>
          <p class="xd-stem" data-hl="q">${marks.html(q.q, hl.q)}</p>
          <div role="radiogroup" aria-label="Question ${k + 1}">${L3.map(L => `<label class="xd-opt ${it.ans === L ? 'on' : ''} ${struck.has(L) ? 'struck' : ''}" data-opt="${L}"><input type="radio" name="xd" value="${L}" ${it.ans === L ? 'checked' : ''}><span class="dot"></span><span class="lt">${L}.</span><span class="ot" data-hl="${L}">${marks.html(q[L], hl[L])}</span></label>`).join('')}</div>
        </section></div>
        ${listOpen ? listHTML() : ''}
        <footer class="xd-foot"><button type="button" class="xd-btn" data-list aria-expanded="${listOpen}">${ICON.list}Question list</button>
          <button type="button" class="xd-btn" data-pen disabled title="Drag over some text first">${ICON.pen}Highlight</button><span class="sp"></span>
          <button type="button" class="xd-btn" data-prev ${k === 0 ? 'disabled' : ''}>Previous</button><button type="button" class="xd-btn pri" data-next ${k === total - 1 ? 'disabled' : ''}>Next</button></footer></div>`;
      if (keep) view.querySelector('.xd-body').scrollTop = keep;
      syncPen();
    }
    function listHTML() {
      const p = part(), rows = s.items.slice(p.from, p.to).map((it, k) => ({ it, k })).filter(x => passes(x.it, filter));
      return `<div class="xd-list" role="dialog" aria-label="Question list"><div class="xd-lh"><b>Question list</b><button type="button" class="xd-btn sm" data-list>Close</button></div>
        <div class="xd-filt">${FILTERS.map(([v, l]) => `<button type="button" data-filter="${v}" aria-pressed="${filter === v}">${l} <span class="num">${count(v)}</span></button>`).join('')}</div>
        ${rows.length ? `<div class="xd-nums">${rows.map(({ it, k }) => `<button type="button" class="${it.ans ? 'ans' : ''} ${it.flagged ? 'flag' : ''} ${p.from + k === s.idx ? 'cur' : ''}" data-jump="${p.from + k}" aria-label="Question ${k + 1}, ${it.ans ? 'answered' : 'unanswered'}${it.flagged ? ', flagged' : ''}">${k + 1}</button>`).join('')}</div>` : '<p class="xd-none">None.</p>'}</div>`;
    }
    function renderIntro() {
      const M = config.MOCKS.full, q = p => `${plural(p.to - p.from, 'question')}`, t = p => util.fmtClock(p.totalMs);
      const steps = [['Introduction', two ? 'not timed here; up to 19 minutes on the day' : 'not timed']];
      s.parts.forEach((p, i) => { if (i) steps.push(['Optional break', `up to ${M.breakMinutes} minutes`]); steps.push([two ? `Session ${i + 1}` : 'Mock', `${q(p)} in ${t(p)}`]); });
      steps.push(['Your result', 'with worked solutions']);
      view.innerHTML = `<div class="xd">${top('Introduction')}
        <div class="xd-body"><section class="xd-q xd-intro"><h2>Before you begin</h2>
          <p>${two ? 'This runs like the exam: one sitting, two sessions.' : 'This mock uses the exam-day screen.'} The screen gives nothing away: no subject names, no pace, no answers until the end. Shortcut keys are off.</p>
          <div class="xd-two"><div><h3>How it runs</h3><ol class="xd-steps">${steps.map(([a, b]) => `<li><b>${a}</b><span>${esc(b)}</span></li>`).join('')}</ol></div>
            <div><h3>The screen</h3><dl class="xd-tools">
              <dt>Answer</dt><dd>Click a choice. Click another one to change it.</dd>
              <dt>Cross out</dt><dd>Right-click a choice. Right-click again to bring it back.</dd>
              <dt>Highlight</dt><dd>Drag over some text, then press Highlight. Do the same to remove it.</dd>
              <dt>Flag</dt><dd>Marks a question you want to come back to.</dd>
              <dt>Question list</dt><dd>Bottom left. Shows what is unanswered or flagged, and takes you there.</dd>
              <dt>Finish</dt><dd>Top right. ${two ? 'Once a session is finished you cannot go back to it.' : 'Ends the mock and shows your result.'}</dd></dl></div></div>
          <p>A blank scores zero and a wrong answer costs nothing extra, so answer everything. Have your calculator, scratch paper and a pen ready.</p>
          ${two ? '<label class="xd-pledge"><input type="checkbox" data-pledge><span>I will sit this in one go, without notes, phone or help.</span></label>' : ''}
        </section></div>
        <footer class="xd-foot"><button type="button" class="xd-btn" data-notnow>Not now</button><span class="sp"></span><button type="button" class="xd-btn pri" data-start ${two ? 'disabled' : ''}>Start ${two ? 'session 1' : 'the mock'}</button></footer></div>`;
    }
    function renderBreak() {
      const M = config.MOCKS.full;
      if (s.breakRemainingMs == null) s.breakRemainingMs = M.breakMinutes * 60000;
      view.innerHTML = `<div class="xd">${top(`Session ${s.part} is finished`)}
        <div class="xd-body"><section class="xd-q xd-break"><h2>Optional break</h2><p class="xd-big num" id="brc">${util.fmtClock(s.breakRemainingMs)}</p>
          <p>Session ${s.part + 1} starts when you press the button, or by itself when the break runs out.</p></section></div>
        <footer class="xd-foot"><span class="sp"></span><button type="button" class="xd-btn pri" data-start>Start session ${s.part + 1}</button></footer></div>`;
      if (brk) brk.stop();
      brk = timer.createCountdown({
        totalMs: M.breakMinutes * 60000, remainingMs: s.breakRemainingMs, now: clock,
        onTick: rem => { s.breakRemainingMs = rem; const c = view.querySelector('#brc'); if (c) c.textContent = util.fmtClock(rem); if (Date.now() - lastSave > 5000) { lastSave = Date.now(); save(); } },
        onExpire: () => startPart()
      });
      brk.start();
    }

    // ---------------------------------------------------------------- moving through it
    function startPart() {
      if (brk) { brk.stop(); brk = null; }
      started = Date.now(); s.stage = 'run'; s.breakRemainingMs = null; listOpen = false; filter = 'all';
      enter(part().from); save(); render(); clk.start();
    }
    function tick() {
      const c = view.querySelector('#xdc'), t = util.fmtClock(part().remainingMs);
      if (c && t !== shown) { shown = t; c.lastElementChild.textContent = t; c.classList.toggle('low', low()); }
      if (Date.now() - lastSave > 5000) { lastSave = Date.now(); save(); }
    }
    function endPart(auto) {
      if (ending) return; ending = true;
      const d = document.querySelector('#dlg'); if (d && d.open) d.close();       // time ran out while the question was open
      leave(); clk.stop();
      if (last()) {
        if (auto) { s.autoSubmitted = true; App.toast('Time is up. Your answers were submitted.', true); }
        finish(s); return;
      }
      if (auto) App.toast(`Time is up for session ${s.part + 1}.`, true);
      s.part++; s.idx = part().from; s.stage = 'break'; listOpen = false; ending = false;
      save(); render();
    }
    async function askFinish() {
      const blank = count('blank'), flagged = count('flag'), what = name(s.part);
      const bits = [blank ? `<b>${plural(blank, 'question')} unanswered</b>: ${blank === 1 ? 'it scores' : 'they score'} zero.` : 'Every question is answered.', flagged ? `${plural(flagged, 'question')} still flagged.` : '', two ? 'You cannot come back to this session.' : ''];
      const v = await App.dialog({ title: `Finish ${what}?`, body: `<p>${bits.filter(Boolean).join(' ')}</p>`, buttons: [{ label: 'Keep working', value: 'cancel', cls: 'ghost' }, { label: `Finish ${what}`, value: 'ok', cls: 'solid' }] });
      if (v === 'ok') endPart(false);
    }
    function go(i) { enter(i); listOpen = false; save(); render(); }

    // ---------------------------------------------------------------- highlighter
    /** The selected letters, per piece of text: [{key, from, to}]. */
    function picked() {
      const sel = window.getSelection(); if (!sel || !sel.rangeCount || sel.isCollapsed || s.stage !== 'run') return [];
      const r = sel.getRangeAt(0), out = [];
      for (const el of view.querySelectorAll('[data-hl]')) {
        if (!r.intersectsNode(el)) continue;
        const all = document.createRange(); all.selectNodeContents(el);
        const cut = all.cloneRange(), before = all.cloneRange();
        if (r.compareBoundaryPoints(Range.START_TO_START, all) > 0) cut.setStart(r.startContainer, r.startOffset);
        if (r.compareBoundaryPoints(Range.END_TO_END, all) < 0) cut.setEnd(r.endContainer, r.endOffset);
        before.setEnd(cut.startContainer, cut.startOffset);
        const from = before.toString().length, to = from + cut.toString().length;
        if (to > from) out.push({ key: el.dataset.hl, from, to });
      }
      return out;
    }
    function syncPen() { const b = view.querySelector('[data-pen]'); if (b) b.disabled = !picked().length; }
    function highlight() {
      const got = picked(), it = s.items[s.idx]; if (!got.length) return;
      const hl = it.hl || (it.hl = {}), off = got.every(g => marks.covers(hl[g.key], g.from, g.to));
      for (const g of got) hl[g.key] = marks[off ? 'remove' : 'add'](hl[g.key], g.from, g.to);
      window.getSelection().removeAllRanges(); save(); render();
    }

    // ---------------------------------------------------------------- start or resume
    if (s.stage === 'review') s.stage = 'run';
    if (s.stage === 'run') { enter(s.idx || part().from); render(); clk.start(); } else render();

    view.addEventListener('change', e => {
      if (e.target.matches('[data-pledge]')) { view.querySelector('[data-start]').disabled = !e.target.checked; return; }
      if (e.target.name === 'xd' && s.stage === 'run' && setAnswer(s, s.idx, e.target.value)) { save(); render(); }
    });
    view.addEventListener('contextmenu', e => { const o = e.target.closest('[data-opt]'); if (!o) return; e.preventDefault(); if (s.stage === 'run' && toggleStrike(s, s.idx, o.dataset.opt)) { save(); render(); } });
    view.addEventListener('mousedown', e => { if (e.target.closest('[data-pen]')) e.preventDefault(); });      // keep the selection
    view.addEventListener('click', async e => {
      if (e.target.closest('[data-opt]') && picked().length) { e.preventDefault(); return; }                    // dragging over a choice is not answering
      const b = e.target.closest('button'); if (!b) return;
      if (e.detail > 1 && b.hasAttribute('data-next') && Date.now() - started < 800) return;                     // the second half of a double-click on Start
      if (b.hasAttribute('data-start')) return startPart();
      if (b.hasAttribute('data-notnow')) { await App.clearSession(); if (App.api) App.api.setFullScreen(false); return App.go('mocks'); }
      if (b.hasAttribute('data-finish')) return askFinish();
      if (b.hasAttribute('data-flag')) { const it = s.items[s.idx]; it.flagged = !it.flagged; save(); return render(); }
      if (b.hasAttribute('data-pen')) return highlight();
      if (b.hasAttribute('data-list')) { listOpen = !listOpen; return render(); }
      if (b.dataset.filter) { filter = b.dataset.filter; return render(); }
      if (b.dataset.jump) return go(Number(b.dataset.jump));
      if (b.hasAttribute('data-prev')) return go(s.idx - 1);
      if (b.hasAttribute('data-next')) return go(s.idx + 1);
    });
    // Escape would leave full screen, and an arrow key would move the answer to the next choice.
    const onKey = e => { if (!document.querySelector('#dlg[open]') && (e.key === 'Escape' || (/^Arrow/.test(e.key) && e.target.name === 'xd'))) e.preventDefault(); };
    const onHide = () => { if (document.hidden) save(); };
    document.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onHide); document.addEventListener('selectionchange', syncPen);
    return {
      stop() {
        leave(); clk.stop(); if (brk) { brk.stop(); brk = null; }
        document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onHide); document.removeEventListener('selectionchange', syncPen);
        document.body.classList.remove('examday'); App.setMockRunning(false);
        if (!s.done && App.data.session && App.data.session.id === s.id) save();
      }
    };
  };
})();
