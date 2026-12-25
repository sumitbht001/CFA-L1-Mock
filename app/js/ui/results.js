/* Results of one attempt: score, time, breakdowns against the 70% practice target, answer changes, confidence, misses, full review. */
(function () {
  'use strict';
  const { util, config, scoring, prompt } = window.CFA;
  const App = window.App, R = App.R, esc = util.esc;

  App.views.results = function (view, params) {
    const att = App.data.attempts.find(a => a.id === (params && params.id));
    if (!att) { view.innerHTML = '<div class="empty">That attempt is no longer in your history.</div>'; return; }
    const s = App.settings(), sc = scoring.scoreAttempt(att, s.tree), T = config.PRACTICE_TARGET;
    const kind = App.KIND[att.kind] || att.kind;
    const used = util.fmtClock(sc.timeUsedMs), limit = att.timeLimitMs ? ' of ' + util.fmtClock(att.timeLimitMs) : '';
    const cf = sc.confidence, confRow = (k, label) => { const r = cf[k], t = r.right + r.wrong; return `<tr><td>${label}</td><td class="r">${r.right}</td><td class="r">${r.wrong}</td><td class="r">${t ? Math.round(r.right / t * 100) + '%' : '–'}</td></tr>`; };
    const tagged = cf.sure.right + cf.sure.wrong + cf.unsure.right + cf.unsure.wrong + cf.guess.right + cf.guess.wrong;
    const missItems = sc.misses.map(i => `<li><button type="button" data-jump="${i}" aria-label="Question ${i + 1}${att.items[i].ans ? '' : ', left blank'}">${i + 1}${att.items[i].ans ? '' : ' ·'}</button></li>`).join('');
    const showModules = sc.byModule.length > 1;
    const subs = config.subjects(s), bySub = scoring.bySubject(sc, subs), order = new Map(subs.flatMap(t => t.modules).map((m, i) => [m.code, i]));
    const cardOpts = i => ({ idx: i, n: i + 1, reveal: true, lock: true, confMode: null, tools: true, tag: true });
    const tagNote = () => {
      const n = sc.misses.filter(i => att.items[i].why).length;
      return sc.misses.length ? `${n} of ${sc.misses.length} tagged. Open a miss below and say why you missed it; the <button type="button" class="linkish" data-go="mistakes">Mistake log</button> collects the patterns.` : '';
    };

    view.innerHTML = `
      <div class="page-h"><h2>${esc(att.title)}</h2><p>${esc(kind)}${att.config && att.config.examDay ? ' · exam-day screen' : ''} · ${esc(new Date(att.created).toLocaleString())}${att.autoSubmitted ? ' · time ran out and it was submitted automatically' : ''}</p>
        <div class="acts"><button class="btn" data-copy>Copy booklet</button>${sc.misses.length ? `<button class="btn" data-retake>Retake only the ${sc.misses.length} I missed</button>` : ''}<button class="btn solid" data-go="dashboard">Home</button></div></div>
      <section class="score"><div class="big num">${Math.round(sc.pct)}<span>%</span></div>
        <div><h3>${sc.correct} of ${sc.total} right ${sc.pct >= T ? `<span class="chip blue">at or above the ${T}% practice target</span>` : `<span class="chip coral">below the ${T}% practice target</span>`}</h3>
          <div class="facts">
            <div><b class="num">${used}</b><span>time used${esc(limit)}</span></div>
            <div><b class="num">${sc.avgSec}s</b><span>average a question (exam pace ${config.PACE_SEC}s)</span></div>
            <div><b class="num">${sc.answered}/${sc.total}</b><span>answered${sc.blank ? ` · ${sc.blank} blank scored zero` : ''}</span></div>
            <div><b class="num">${sc.changes.wrongToRight} / ${sc.changes.rightToWrong}</b><span>changes wrong→right / right→wrong</span></div>
          </div></div></section>
      <div class="cols">
        <section class="sheet"><h3>${bySub.length > 1 ? 'By subject' : esc(bySub.length && bySub[0].chapters.length ? bySub[0].name + ', by chapter' : 'By subject')}</h3><div class="bars">${bySub.map(t => (bySub.length > 1 || !t.chapters.length ? R.barRow(t) : '') + t.chapters.map(r => R.barRow(r).replace('class="brow"', `class="brow${bySub.length > 1 ? ' bchap' : ''}"`)).join('')).join('')}</div><p class="small mute">Black tick: ${T}% practice target. Last column: right/total · average seconds a question.</p></section>
        <section class="sheet"><h3>Confidence</h3>
          <table class="wt"><thead><tr><th>Marked</th><th class="r">Right</th><th class="r">Wrong</th><th class="r">Accuracy</th></tr></thead><tbody>
            ${confRow('sure', 'Sure')}${confRow('unsure', 'Unsure')}${confRow('guess', 'Guess')}${confRow('none', 'Not marked')}</tbody></table>
          <p class="small">${sc.guessedRight ? `<b>${sc.guessedRight}</b> right but guessed: they go into mistake review as well, so the luck gets checked.` : tagged ? 'No lucky guesses this time.' : (att.config || {}).examDay ? 'The exam-day screen has no confidence buttons, as in the exam. Use the practice screen to see how well your confidence matches your accuracy.' : 'Mark Sure, Unsure or Guess with 1/2/3 to see how well your confidence matches your accuracy.'}</p>
          <h3>Missed and blank</h3>${missItems ? `<ul class="misslist">${missItems}</ul><p class="small mute">Click a number to jump to it. A dot marks a blank.</p><p class="small" id="tagnote">${tagNote()}</p>` : '<p class="small">None. Every question right.</p>'}</section>
      </div>
      ${showModules ? `<section class="sheet"><h3>By module</h3><div class="bars">${sc.byModule.slice().sort((a, b) => (order.get(a.code) ?? 1e4) - (order.get(b.code) ?? 1e4)).map(r => R.barRow(r, r.name)).join('')}</div></section>` : ''}
      <section class="sheet"><details id="rv" ${['drill', 'review', 'mistakes'].includes(att.kind) && !(params && params.jump != null) ? '' : 'open'}><summary>Full review with worked solutions (${sc.total})</summary>
        <div id="paper">${att.items.map((it, i) => R.qCard(it, cardOpts(i))).join('')}</div></details></section>`;

    const rerender = i => { const el = view.querySelector('#q' + i); if (el) el.outerHTML = R.qCard(att.items[i], cardOpts(i)); };
    const jumpTo = i => { view.querySelector('#rv').open = true; const el = view.querySelector('#q' + i); if (el) { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); } };
    if (params && params.jump != null) requestAnimationFrame(() => jumpTo(Number(params.jump)));
    R.bindTools(view, () => att.items, rerender);
    view.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.why) {
        const i = Number(b.dataset.i);
        await App.tagMiss(att.id, i, b.dataset.why);
        rerender(i); const tn = view.querySelector('#tagnote'); if (tn) tn.innerHTML = tagNote();
        return;
      }
      if (b.dataset.jump) jumpTo(Number(b.dataset.jump));
      if (b.dataset.go) App.go(b.dataset.go);
      if (b.hasAttribute('data-copy')) App.copy(prompt.booklet(att.title, att.items), 'Booklet copied, with answers at the end');
      if (b.hasAttribute('data-retake')) App.retakeMissed(att);
    });
  };
})();
