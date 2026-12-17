/* Dashboard: exam countdown, due reviews, streak, readiness, module heatmap, weakest modules, trends, daily volume, bank coverage. */
(function () {
  'use strict';
  const { util, config, scoring, formulas: fx } = window.CFA;
  const App = window.App, R = App.R, esc = util.esc;

  App.views.dashboard = function (view) {
    const s = App.settings(), tree = s.tree, today = util.dayKey();
    const studied = config.studiedSet(s), qs = App.data.questions, atts = App.data.attempts.filter(a => a.finished);
    const ms = scoring.moduleStats(qs, App.data.stats, tree);
    const days = scoring.perDay(atts), todayN = days.get(today) || 0, streak = scoring.streak(days, today);
    const ready = scoring.readiness(atts, s), due = App.dueIds().length;
    const left = util.daysBetween(today, s.examDate);
    const examTxt = new Date(util.parseDay(s.examDate)).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    const sess = App.data.session;

    // Resume banner
    let resume = '';
    if (sess && !sess.done) {
      const answered = sess.items.filter(i => i.ans).length;
      resume = `<div class="banner"><div><b>${esc(sess.title)}</b> is still open: ${answered} of ${sess.items.length} answered${sess.timed && sess.parts ? `, ${util.fmtClock(sess.parts[sess.part].remainingMs)} left` : ''}.</div><div class="acts"><button class="btn solid" data-resume>Resume</button><button class="btn ghost" data-discard>Discard</button></div></div>`;
    }

    // Heatmap
    const heat = tree.filter(c => c.topic === 'QM').map(c => `<div class="hrow"><div class="hl"><b>${esc(c.code)} ${esc(c.name)}</b></div><div class="hcells">${c.modules.map(m => {
      const r = ms.get(m.code), locked = !studied.has(m.code);
      const cls = locked ? 'locked' : R.accClass(r.acc);
      const txt = locked ? 'locked' : r.acc == null ? '–' : Math.round(r.acc * 100) + '%';
      return `<button type="button" class="hc ${cls}" data-drill="${esc(m.code)}" title="${esc(m.code + ' ' + m.name)}${r.answers ? ` · ${r.right}/${r.answers} right` : ''}"><b>${esc(m.code)}</b>${txt}</button>`;
    }).join('')}</div></div>`).join('');

    // Weakest five
    const weak = scoring.weakest(ms, studied, 5, 3);
    const weakHTML = weak.length ? `<ul class="weak">${weak.map(r => `<li><div><b>${esc(r.code)}</b> ${esc(r.name)}<div class="small mute">${r.right}/${r.answers} right</div></div><span class="chip coral">${Math.round(r.acc * 100)}%</span><button class="btn sm" data-weak="${esc(r.code)}">Drill 10</button></li>`).join('')}</ul>`
      : `<p class="empty">Answer at least three questions in a studied module and your weakest modules will show here.</p>`;

    // Trend per chapter (8 weeks)
    const trend = scoring.chapterTrend(atts, tree, 8, today);
    const spark = tree.filter(c => c.topic === 'QM').map(c => {
      const vals = (trend.get(c.code) || []).map(w => w.total ? Math.round(w.right / w.total * 100) : null);
      const last = [...vals].reverse().find(v => v != null);
      return `<div class="sp"><div class="h"><span>${esc(c.code)} ${esc(c.name)}</span><b>${last == null ? '–' : last + '%'}</b></div>${R.chart(R.sparkline(vals))}</div>`;
    }).join('');

    // Questions per day (30 days)
    const last30 = Array.from({ length: 30 }, (_, i) => { const d = util.addDays(today, i - 29); return { day: d, n: days.get(d) || 0 }; });

    // Coverage
    const target = s.bankTarget, mods = config.modules(tree, 'QM'), atTarget = mods.filter(m => ms.get(m.code).count >= target).length;
    const cov = tree.filter(c => c.topic === 'QM').map(c => `<div class="cr"><div class="small"><b>${esc(c.code)}</b> ${esc(c.name)}</div><div class="mods">${c.modules.map(m => { const n = ms.get(m.code).count; return `<button type="button" class="m ${n >= target ? 'full' : ''} hc" data-fill="${esc(m.code)}" title="${esc(m.code + ' ' + m.name)}: ${n} of ${target}"><b>${esc(m.code)}</b><span class="num">${n}/${target}</span><span class="track"><span class="fill" data-w="${Math.min(100, n / target * 100)}"></span></span></button>`; }).join('')}</div></div>`).join('');

    // Why I miss (last 4 weeks)
    const mix = scoring.mistakeMix(atts, 28, today), mixMax = Math.max(1, ...Object.values(mix.counts));
    const mixHTML = mix.total
      ? `${config.WHY.map(w => `<div class="mix"><span class="nm" title="${esc(w.hint)}">${esc(w.label)}</span><span class="track"><span class="fill" data-w="${mix.counts[w.code] / mixMax * 100}"></span></span><span class="v num">${mix.counts[w.code]}</span></div>`).join('')}
         <p class="small">${mix.tagged} of ${mix.total} misses tagged.${mix.untagged ? ` <button type="button" class="linkish" data-go="mistakes">Tag the other ${mix.untagged}</button>` : ''}</p>`
      : '<p class="empty">No misses in the last 4 weeks. When you miss one, say why on the results page and your patterns show here.</p>';

    const topics = s.topics.map(t => `<span class="chip ${t.active ? 'solid' : 'soon'}" title="${esc(t.name)}">${esc(t.code)}${t.active ? '' : ' · coming soon'}</span>`).join(' ');

    const fs = fx.summary(App.data.fxStats, today);
    const fxHTML = fs.n
      ? `<div class="fx-facts"><div><b class="num">${fs.practised}</b><span>formulas drilled</span></div><div><b class="num">${Math.round(fs.acc * 100)}%</b><span>right</span></div><div><b class="num">${fs.avgSec} s</b><span>average, pace ${config.PACE_SEC} s</span></div><div><b class="num">${fs.due}</b><span>due today</span></div></div>
        <div class="acts"><button class="btn sm ${fs.due ? 'solid' : ''}" data-fxgo="${fs.due ? 'due' : 'list'}">${fs.due ? `Drill the ${fs.due} due` : 'Speed drill'}</button><button class="btn sm ghost" data-go="formulas">All formulas</button></div>`
      : `<p class="small">${fx.count} formulas with calculators, BA II Plus keystrokes and Excel blocks. The speed drill gives you fresh numbers against the ${config.PACE_SEC}-second pace, and schedules each formula's next review.</p><div class="acts"><button class="btn sm solid" data-fxgo="list">Try a speed drill</button><button class="btn sm ghost" data-go="formulas">Open Formulas</button></div>`;
    view.innerHTML = `
      ${resume}
      <div class="page-h"><h2>Your booklet at a glance</h2><div class="acts"><button class="btn solid" data-go="drill">Start a drill</button><button class="btn" data-go="mocks">Take a mock</button></div></div>
      <div class="strip">
        <div><span class="lbl">Exam</span><div class="v num">${left >= 0 ? left : 0}<small> days</small></div><div class="s">${esc(examTxt)}</div></div>
        <div><span class="lbl">Due for review today</span><div class="v num">${due}</div><div class="s">${due ? '<button class="btn sm" data-go="review">Review now</button>' : 'Nothing due'}</div></div>
        <div><span class="lbl">Daily streak</span><div class="v num">${streak}<small> day${streak === 1 ? '' : 's'}</small></div><div class="s">at least one question a day</div></div>
        <div><span class="lbl">Today</span><div class="v num">${todayN}<small> / ${s.dailyGoal}</small></div><div class="s">${todayN >= s.dailyGoal ? 'Daily goal met' : `${s.dailyGoal - todayN} to your daily goal`}</div></div>
        <div><span class="lbl">Readiness (practice estimate)</span><div class="v num">${ready.pct == null ? '–' : ready.pct + '%'}</div><div class="s">${ready.n ? `from ${ready.n} timed questions` : 'needs timed questions'}</div></div>
      </div>
      <p class="small mute">Topics: ${topics}</p>
      <div class="cols dash">
        <section class="sheet"><h3>Module heatmap</h3><div class="heat">${heat}</div>
          <div class="keyrow"><span class="hc a1">&lt;50%</span><span class="hc a2">50–59</span><span class="hc a3">60–69</span><span class="hc a4">70–84</span><span class="hc a5">85+</span><span class="hc none">no answers</span><span class="hc locked">not studied yet</span></div></section>
        <div>
          <section class="sheet"><h3>Weakest 5 modules</h3>${weakHTML}</section>
          <section class="sheet"><h3>Why I miss, last 4 weeks</h3>${mixHTML}</section>
          <section class="sheet"><h3>Formula speed</h3>${fxHTML}</section>
          <section class="sheet readiness"><h3>Readiness</h3><div class="big num ${ready.pct == null ? 'none' : ''}">${ready.pct == null ? '–' : ready.pct + '<span>%</span>'}</div>
            <p class="small">${ready.n ? `Weighted accuracy on <b>${ready.n}</b> timed question${ready.n === 1 ? '' : 's'} (mocks and timed drills), weighted by exam topic weights.` : 'Take a mock or a timed drill to get an estimate.'}</p>
            <p class="small mute">This is a practice estimate, not a pass prediction. CFA Institute publishes no fixed pass mark.</p></section>
        </div>
      </div>
      <section class="sheet"><h3>Accuracy trend by chapter, last 8 weeks</h3><div class="spark">${spark}</div><p class="small mute">Dashed line: 70% practice target.</p></section>
      <div class="cols">
        <section class="sheet"><h3>Questions per day, last 30 days</h3>${R.chart(R.dayBars(last30, s.dailyGoal))}<p class="small mute">Dashed line: your daily goal of ${s.dailyGoal}. Blue bars met it.</p></section>
        <section class="sheet"><h3>Bank coverage</h3><p class="small">${atTarget} of ${mods.length} modules have ${target}+ questions. ${qs.length} questions in the bank. Click a module to ask Claude for more.</p><div class="cov">${cov}</div></section>
      </div>`;
    R.mountCharts(view);
    App.cleanup = R.unmountCharts;

    view.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.fxgo) App.go('formulas', { mode: 'drill', pool: t.dataset.fxgo });
      else if (t.dataset.go) App.go(t.dataset.go);
      else if (t.dataset.drill) App.go('drill', { modules: [t.dataset.drill] });
      else if (t.dataset.weak) App.startDrill({ scope: { type: 'modules', modules: [t.dataset.weak] }, count: 10, order: 'weakest', diff: 'any', timer: false, reveal: 'each', title: 'Weak spot: ' + App.moduleLabel(t.dataset.weak) });
      else if (t.dataset.fill) App.go('import', { module: t.dataset.fill });
      else if (t.hasAttribute('data-resume')) App.resumeSession();
      else if (t.hasAttribute('data-discard')) { if (await App.confirm('Discard this session?', 'Your answers in it will not be saved to your history.', 'Discard', true)) { await App.clearSession(); App.go('dashboard'); } }
    });
  };
})();
