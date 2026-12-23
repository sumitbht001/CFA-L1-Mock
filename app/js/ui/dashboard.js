/* Dashboard: exam countdown, due reviews, streak, readiness, module heatmap, weakest modules, trends, daily volume, bank coverage. */
(function () {
  'use strict';
  const { util, config, scoring, formulas: fx } = window.CFA;
  const App = window.App, R = App.R, esc = util.esc;

  App.views.dashboard = function (view) {
    const s = App.settings(), tree = s.tree, today = util.dayKey();
    const live = tree.filter(c => s.topics.some(t => t.active && t.code === c.topic));   // chapters of the topics that are switched on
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
    const heat = live.map(c => `<div class="hrow"><div class="hl" title="${esc(c.code + ' ' + c.name)}"><b>${esc(c.code)} ${esc(c.name)}</b></div><div class="hcells">${c.modules.map(m => {
      const r = ms.get(m.code), locked = !studied.has(m.code);
      const cls = locked ? 'locked' : R.accClass(r.acc);
      const txt = locked ? '·' : r.acc == null ? '–' : Math.round(r.acc * 100) + '%';
      return `<button type="button" class="hc ${cls}" data-drill="${esc(m.code)}" title="${esc(m.code + ' ' + m.name)}${r.answers ? ` · ${r.right}/${r.answers} right` : ''}"><b>${esc(m.code)}</b>${txt}</button>`;
    }).join('')}</div></div>`).join('');

    // Weakest five
    const weak = scoring.weakest(ms, studied, 5, 3);
    const weakHTML = weak.length ? `<ul class="weak">${weak.map(r => `<li><div><b>${esc(r.code)}</b> ${esc(r.name)}<div class="small mute">${r.right}/${r.answers} right</div></div><span class="chip coral">${Math.round(r.acc * 100)}%</span><button class="btn sm" data-weak="${esc(r.code)}">Drill 10</button></li>`).join('')}</ul>`
      : `<p class="empty">Your weakest modules show here once you have answered three questions in a studied module.</p>`;

    // Trend per chapter (8 weeks)
    const trend = scoring.chapterTrend(atts, tree, 8, today);
    const spark = live.map(c => {
      const vals = (trend.get(c.code) || []).map(w => w.total ? Math.round(w.right / w.total * 100) : null);
      const last = [...vals].reverse().find(v => v != null);
      return `<div class="sp"><div class="h"><span>${esc(c.code)} ${esc(c.name)}</span><b>${last == null ? '–' : last + '%'}</b></div>${R.chart(R.sparkline(vals))}</div>`;
    }).join('');

    // Questions per day (30 days)
    const last30 = Array.from({ length: 30 }, (_, i) => { const d = util.addDays(today, i - 29); return { day: d, n: days.get(d) || 0 }; });

    // Coverage
    const target = s.bankTarget, mods = config.modules(live), atTarget = mods.filter(m => ms.get(m.code).count >= target).length;
    const cov = live.map(c => `<div class="cr"><div class="small"><b>${esc(c.code)}</b> ${esc(c.name)}</div><div class="mods">${c.modules.map(m => { const n = ms.get(m.code).count; return `<button type="button" class="m ${n >= target ? 'full' : ''} hc" data-fill="${esc(m.code)}" title="${esc(m.code + ' ' + m.name)}: ${n} of ${target}"><b>${esc(m.code)}</b><span class="num">${n}/${target}</span><span class="track"><span class="fill" data-w="${Math.min(100, n / target * 100)}"></span></span></button>`; }).join('')}</div></div>`).join('');

    // Why I miss (last 4 weeks)
    const mix = scoring.mistakeMix(atts, 28, today), mixMax = Math.max(1, ...Object.values(mix.counts));
    const mixHTML = mix.total
      ? `${config.WHY.map(w => `<div class="mix"><span class="nm" title="${esc(w.hint)}">${esc(w.label)}</span><span class="track"><span class="fill" data-w="${mix.counts[w.code] / mixMax * 100}"></span></span><span class="v num">${mix.counts[w.code]}</span></div>`).join('')}
         <p class="small">${mix.tagged} of ${mix.total} misses tagged.${mix.untagged ? ` <button type="button" class="linkish" data-go="mistakes">Tag the other ${mix.untagged}</button>` : ''}</p>`
      : '<p class="empty">No misses in the last 4 weeks. When you miss one, say why on the results page and your patterns show here.</p>';

    const fs = fx.summary(App.data.fxStats, today);
    const fxHTML = fs.n
      ? `<div class="fx-facts"><div><b class="num">${fs.practised}</b><span>formulas drilled</span></div><div><b class="num">${Math.round(fs.acc * 100)}%</b><span>right</span></div><div><b class="num">${fs.avgSec} s</b><span>average, pace ${config.PACE_SEC} s</span></div><div><b class="num">${fs.due}</b><span>due today</span></div></div>
        <div class="acts"><button class="btn sm ${fs.due ? 'solid' : ''}" data-fxgo="${fs.due ? 'due' : 'list'}">${fs.due ? `Drill the ${fs.due} due` : 'Speed drill'}</button><button class="btn sm ghost" data-go="formulas">All formulas</button></div>`
      : `<p class="small mute">${fx.count} formulas with calculators and BA II Plus keystrokes. The speed drill gives you fresh numbers against the ${config.PACE_SEC}-second pace.</p><div class="acts"><button class="btn sm solid" data-fxgo="list">Try a speed drill</button><button class="btn sm ghost" data-go="formulas">Open Formulas</button></div>`;

    // Today: one line of plan and one clear next step
    const lm = atts.find(a => ['quant', 'long', 'full'].includes(a.kind)), lastMock = lm ? { a: lm, sc: scoring.scoreAttempt(lm, tree) } : null;
    const hour = new Date().getHours(), hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const dateTxt = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const goalLeft = Math.max(0, s.dailyGoal - todayN), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const plan = [];
    if (due) plan.push(`${plural(due, 'question')} due for review`);
    if (fs.due) plan.push(`${plural(fs.due, 'formula')} due`);
    plan.push(goalLeft ? `${plural(goalLeft, 'question')} to your daily goal` : 'your daily goal is met');
    const planTxt = plan.length > 1 ? plan.slice(0, -1).join(', ') + ' and ' + plan[plan.length - 1] : plan[0];
    const C = 2 * Math.PI * 62, done = Math.min(1, s.dailyGoal ? todayN / s.dailyGoal : 0);
    const ring = `<div class="ring" data-stat="today" title="Questions answered today"><svg viewBox="0 0 148 148" aria-hidden="true"><circle class="rt" cx="74" cy="74" r="62"/><circle class="rv" cx="74" cy="74" r="62" stroke-dasharray="${(done * C).toFixed(1)} ${C.toFixed(1)}"/></svg><div><b class="num">${todayN}</b><small>of ${s.dailyGoal} today</small></div></div>`;
    const primary = due ? `<button class="btn solid" data-go="review">Review the ${due} due</button><button class="btn" data-go="drill">Start a drill</button>`
      : `<button class="btn solid" data-go="drill">Start a drill</button>`;

    view.innerHTML = `
      ${resume}
      <section class="hero">
        <div><p class="eyebrow">${hello} · ${esc(dateTxt)}</p>
          <h2><span class="num">${left >= 0 ? left : 0}</span> day${left === 1 ? '' : 's'} to your exam</h2>
          <p class="hs">${esc(examTxt)}. Today: ${esc(planTxt)}.</p>
          <div class="acts">${primary}<button class="btn" data-go="mocks">Take a mock</button></div></div>
        ${ring}
      </section>
      <div class="tiles">
        <button type="button" class="tile" data-stat="due" data-go="review"><span class="k">Due for review</span><b class="num">${due}</b><span class="s">${due ? 'missed or guessed, back today' : 'Nothing due today'}</span></button>
        <div class="tile" data-stat="streak"><span class="k">Daily streak</span><b class="num">${streak}<small> day${streak === 1 ? '' : 's'}</small></b><span class="s">at least one question a day</span></div>
        ${lastMock ? `<button type="button" class="tile" data-stat="mock" data-view="${esc(lastMock.a.id)}"><span class="k">Last mock</span><b class="num">${Math.round(lastMock.sc.pct)}<small>%</small></b><span class="s">${esc(App.KIND[lastMock.a.kind] || 'Mock')} · ${esc(new Date(lastMock.a.created).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }))}</span></button>`
          : `<button type="button" class="tile" data-stat="mock" data-go="mocks"><span class="k">Last mock</span><b class="num">–</b><span class="s">No mock yet. Try the Quant mock</span></button>`}
        <button type="button" class="tile" data-stat="ready" data-go="mocks" title="Weighted accuracy on timed questions (mocks and timed drills). A practice estimate, not a pass prediction: CFA Institute publishes no fixed pass mark."><span class="k">Readiness</span><b class="num">${ready.pct == null ? '–' : ready.pct + '<small>%</small>'}</b><span class="s">${ready.n ? `practice estimate · ${ready.n} timed` : 'take a mock to get one'}</span></button>
      </div>
      <div class="cols dash">
        <section class="sheet"><div class="sh"><h3>Module heatmap</h3><span class="small mute">Accuracy by module. Click one to drill it.</span></div><div class="heat">${heat}</div>
          <div class="keyrow"><span class="hc a1">&lt;50%</span><span class="hc a2">50–59</span><span class="hc a3">60–69</span><span class="hc a4">70–84</span><span class="hc a5">85+</span><span class="hc none">no answers</span><span class="hc locked">not studied</span></div></section>
        <div class="stack">
          <section class="sheet"><h3>Focus next</h3>${weakHTML}</section>
          <section class="sheet"><h3>Why I miss, last 4 weeks</h3>${mixHTML}</section>
          <section class="sheet"><h3>Formula speed</h3>${fxHTML}</section>
        </div>
      </div>
      <section class="sheet insights"><div class="sh"><h3>Progress</h3><div class="tabseg" role="tablist" aria-label="Progress charts">
          <button type="button" role="tab" data-ins="trend" aria-selected="true">Accuracy trend</button><button type="button" role="tab" data-ins="days" aria-selected="false">Questions per day</button><button type="button" role="tab" data-ins="cov" aria-selected="false">Bank coverage</button></div></div>
        <div data-pane="trend"><div class="spark">${spark}</div><p class="small mute">Last 8 weeks by chapter. Dashed line: 70% practice target.</p></div>
        <div data-pane="days" hidden>${R.chart(R.dayBars(last30, s.dailyGoal))}<p class="small mute">Last 30 days. Dashed line: your daily goal of ${s.dailyGoal}; blue bars met it.</p></div>
        <div data-pane="cov" hidden><p class="small">${atTarget} of ${mods.length} modules have ${target}+ questions; ${qs.length} questions in the bank. Click a module to ask Claude for more.</p><div class="cov">${cov}</div></div>
      </section>`;
    R.mountCharts(view);
    App.cleanup = R.unmountCharts;

    view.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.ins) {
        view.querySelectorAll('[data-ins]').forEach(b => b.setAttribute('aria-selected', String(b === t)));
        view.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== t.dataset.ins; });
      } else if (t.dataset.fxgo) App.go('formulas', { mode: 'drill', pool: t.dataset.fxgo });
      else if (t.dataset.go) App.go(t.dataset.go);
      else if (t.dataset.view) App.go('results', { id: t.dataset.view });
      else if (t.dataset.drill) App.go('drill', { modules: [t.dataset.drill] });
      else if (t.dataset.weak) App.startDrill({ scope: { type: 'modules', modules: [t.dataset.weak] }, count: 10, order: 'weakest', diff: 'any', timer: false, reveal: 'each', title: 'Weak spot: ' + App.moduleLabel(t.dataset.weak) });
      else if (t.dataset.fill) App.go('import', { module: t.dataset.fill });
      else if (t.hasAttribute('data-resume')) App.resumeSession();
      else if (t.hasAttribute('data-discard')) { if (await App.confirm('Discard this session?', 'Your answers in it will not be saved to your history.', 'Discard', true)) { await App.clearSession(); App.go('dashboard'); } }
    });
  };
})();
