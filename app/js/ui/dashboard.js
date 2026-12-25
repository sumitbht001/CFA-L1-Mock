/* Dashboard: exam countdown, due reviews, streak, readiness, module heatmap, weakest modules, trends, daily volume, bank coverage. */
(function () {
  'use strict';
  const { util, config, scoring, formulas: fx } = window.CFA;
  const App = window.App, R = App.R, esc = util.esc;

  // ---------------------------------------------------------------- readiness: the tile, and the page behind it that explains it
  const READY_WORD = { early: 'Too early to judge', not: 'Not yet', close: 'Close', on: 'On track' };
  const readyNow = () => scoring.readiness(App.data.attempts, App.settings(), { skip: new Set(App.data.questions.filter(q => q.reported).map(q => q.id)), bank: App.data.questions });
  function readyTile(r) {
    const some = r.state !== 'none', subs = `${r.covered} of ${r.topics} subjects`;
    return `<button type="button" class="tile" data-stat="ready" data-ready title="What your timed mocks say so far. Open it to see how it is worked out."><span class="k">Readiness</span><b class="num">${some ? `${r.lo}–${r.hi}<small>%</small>` : '–'}</b><span class="s">${some ? `${READY_WORD[r.state]} · ${subs}` : r.n ? 'no range yet: see what is missing' : 'take a mock to get one'}</span></button>`;
  }
  async function readyDialog() {
    const s = App.settings(), r = readyNow(), T = config.PRACTICE_TARGET, need = r.need, subs = config.subjects(s), thin = subs.filter(t => r.byTopic[t.code] && !r.byTopic[t.code].enough);
    const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, weeks = r.lastAt ? Math.floor((Date.now() - r.lastAt) / 604800000) : 0;
    const say = {
      none: `<b>No range yet.</b> It takes ${need.minAnswers} questions met for the first time in timed mocks, with at least ${need.minPerTopic} each in subjects worth half the exam. So far: ${many(r.n, 'question')}, and ${many(r.covered, 'subject')} with enough.`,
      early: `<b>Too early to judge.</b> The range is wide because ${thin.length ? `${many(thin.length, 'subject')} ${thin.length === 1 ? 'has' : 'have'} too few answers` : 'there are few recent answers'}.`,
      not: `<b>Not yet.</b> Even the top of the range is below the ${T}% practice target.`,
      close: `<b>Close.</b> The ${T}% practice target is inside the range.`,
      on: `<b>On track.</b> Even the bottom of the range reaches the ${T}% practice target.`
    }[r.state];
    const L = r.left, out = [[L.repeats, 'to questions you had met before'], [L.retakes, 'in retakes'], [L.drills, 'in drills and reviews'], [L.unfinished, 'in sessions left mostly blank'], [L.reported, 'to questions you reported'], [L.changed, 'to questions whose key and choices you changed']].filter(x => x[0]).map(([n, w]) => `${n} ${w}`);
    const rows = subs.filter(t => r.byTopic[t.code]).map(t => { const x = r.byTopic[t.code]; const row = R.barRow({ code: t.code, name: t.name, pct: x.enough ? x.pct : null, correct: x.right, total: x.n }); return x.enough ? row : row.replace(`${x.right}/${x.n}`, x.n ? `${x.n} of ${need.minPerTopic}` : 'not tested'); }).join('');
    // Only questions never met can fill a subject, so a mock is offered only where there are enough of those.
    const fresh = {}; for (const q of App.data.questions) if (!q.reported && !r.met(q)) fresh[q.topic] = (fresh[q.topic] || 0) + 1;
    const next = thin.find(t => (fresh[t.code] || 0) >= need.minPerTopic - r.byTopic[t.code].n), get = !next && thin[0];
    const doubt = App.quality().counts.key;
    const v = await App.dialog({
      title: 'Readiness', onOpen: d => App.applyWidths(d),
      body: `<div class="ready">${r.state === 'none' ? '' : `<p class="big num">${r.lo}–${r.hi}<span>%</span></p>`}<p>${say}</p></div>
        ${r.state === 'none' ? '' : `<p class="small">If you sat an exam today made of questions like yours, about 8 times in 10 the score would land in this range.${thin.length ? ` That holds once every subject has enough answers. Until then the range also covers everything from guessing to ${need.high * 100}% right in ${thin.length === 1 ? esc(thin[0].name) : `the ${thin.length} subjects without enough`}.` : ''}${weeks >= 6 ? ` The last mock with questions new to you was ${weeks} weeks ago, so the range is wider.` : ''}</p>`}
        <h3>By subject</h3><div class="bars">${rows}</div>
        <h3>What counts</h3><p class="small">Only the first time you meet a question, in a session of a timed mock you answered at least half of. A blank there counts as wrong, as in the exam. Newer answers count more: after six weeks an answer has half its weight. A subject needs ${need.minPerTopic} answers to be judged. If you correct a wrong key in the Bank, your earlier answers are marked with the new key here.</p>
        <p class="small mute">${out.length ? `Left out: ${esc(out.length > 1 ? out.slice(0, -1).join(', ') + ' and ' + out[out.length - 1] : out[0])}.` : 'Nothing has been left out.'}</p>
        ${doubt ? `<p class="small"><b>${many(doubt, 'question')} in your bank may have a wrong key</b>, which can pull this range off. See Bank, Question checks.</p>` : ''}
        <p class="note">This is not your chance of passing. CFA Institute does not publish the percentage needed to pass, and your questions may be easier or harder than the exam’s. ${T}% is a practice target.</p>`,
      buttons: [{ label: 'Close', value: 'cancel', cls: 'ghost' }, { label: next ? `Mock ${next.name}` : get ? 'Import new questions' : 'Take a mock', value: get ? 'import' : 'mock', cls: 'solid' }]
    });
    if (v === 'import') App.go('import', get.chapters.length ? { module: get.chapters[0].modules[0].code } : {});
    if (v === 'mock') App.go('mocks', next ? { topic: next.code } : {});
  }

  App.views.dashboard = function (view) {
    const s = App.settings(), tree = s.tree, today = util.dayKey();
    const subs = config.subjects(s), open = new Set(s.openSubjects || []);
    const studied = config.studiedSet(s), qs = App.data.questions, atts = App.data.attempts.filter(a => a.finished);
    const ms = scoring.moduleStats(qs, App.data.stats, tree);
    const days = scoring.perDay(atts), todayN = days.get(today) || 0, streak = scoring.streak(days, today);
    const due = App.dueIds().length;
    const left = util.daysBetween(today, s.examDate);
    const examTxt = new Date(util.parseDay(s.examDate)).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    const sess = App.data.session;

    // Resume banner
    let resume = '';
    if (sess && !sess.done) {
      const answered = sess.items.filter(i => i.ans).length;
      resume = `<div class="banner"><div><b>${esc(sess.title)}</b> is still open: ${answered} of ${sess.items.length} answered${sess.timed && sess.parts ? `, ${util.fmtClock(sess.parts[sess.part].remainingMs)} left` : ''}.</div><div class="acts"><button class="btn solid" data-resume>Resume</button><button class="btn ghost" data-discard>Discard</button></div></div>`;
    }

    // One row per subject, always all of them. A row opens to its modules: by chapter when there are several, else by name.
    const sums = new Map(subs.map(t => [t.code, scoring.sumModules(ms, t.modules.map(m => m.code))]));
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const subject = (kind, t, o) => `<details class="subj" data-subj="${kind}:${esc(t.code)}" ${open.has(kind + ':' + t.code) ? 'open' : ''}>
        <summary><span class="sn"><b>${esc(t.name)}</b><small>${o.meta}</small></span><span class="mini" aria-hidden="true">${t.modules.map(m => `<i class="${o.cls(m)}"></i>`).join('')}</span>${o.end}</summary>
        <div class="sbody">${t.chapters.length ? (t.chapters.length > 1 ? t.chapters.map(o.chapter).join('') : `<div class="mitems">${t.modules.map(o.item).join('')}</div>`) : '<p class="small mute">No modules yet: add them in Settings, under Module tree.</p>'}${o.foot || ''}</div></details>`;

    // Heatmap
    const cell = m => { const r = ms.get(m.code), locked = !studied.has(m.code); return { r, cls: locked ? 'locked' : R.accClass(r.acc), txt: locked ? '·' : r.acc == null ? '–' : Math.round(r.acc * 100) + '%' }; };
    const tip = m => { const r = ms.get(m.code); return `${m.code} ${m.name}${r.answers ? ` · ${r.right}/${r.answers} right` : r.count ? '' : ' · no questions yet'}`; };
    const heat = subs.map(t => {
      const x = sums.get(t.code), first = t.modules[0];
      return subject('heat', t, {
        meta: !x.count ? 'No questions yet' : !x.answers ? `${plural(x.count, 'question')}, not started` : `${x.right}/${x.answers} right · ${x.tried} of ${t.modules.length} modules tried`,
        cls: m => cell(m).cls, end: `<span class="hc ${R.accClass(x.acc)}">${x.acc == null ? '–' : Math.round(x.acc * 100) + '%'}</span>`,
        chapter: c => `<div class="hrow"><div class="hl" title="${esc(c.code + ' ' + c.name)}"><b>${esc(c.code)} ${esc(c.name)}</b></div><div class="hcells">${c.modules.map(m => { const k = cell(m); return `<button type="button" class="hc ${k.cls}" data-drill="${esc(m.code)}" title="${esc(tip(m))}"><b>${esc(m.code)}</b>${k.txt}</button>`; }).join('')}</div></div>`,
        item: m => { const k = cell(m); return `<button type="button" class="mitem" data-drill="${esc(m.code)}" title="${esc(tip(m))}"><span class="hc ${k.cls}">${k.txt}</span><span><small>${esc(m.code)}</small>${esc(m.name)}</span></button>`; },
        foot: first ? `<div class="acts">${x.count ? `<button type="button" class="btn sm solid" data-drillsub="${esc(t.code)}">Drill ${esc(t.name)}</button>` : ''}<button type="button" class="btn sm ${x.count ? 'ghost' : 'solid'}" data-fill="${esc(first.code)}">${x.count ? 'Get more questions' : `Get questions for ${esc(t.name)}`}</button></div>` : ''
      });
    }).join('');

    // Weakest five
    const weak = scoring.weakest(ms, studied, 5, 3);
    const weakHTML = weak.length ? `<ul class="weak">${weak.map(r => `<li><div><b>${esc(r.code)}</b> ${esc(r.name)}<div class="small mute">${r.right}/${r.answers} right</div></div><span class="chip coral">${Math.round(r.acc * 100)}%</span><button class="btn sm" data-weak="${esc(r.code)}">Drill 10</button></li>`).join('')}</ul>`
      : `<p class="empty">Your weakest modules show here once you have answered three questions in a studied module.</p>`;

    // Trend (8 weeks): one line per subject, then the chapters of subjects that have several
    const trend = scoring.chapterTrend(atts, tree, 8, today);
    const line = (name, chs) => {
      const vals = Array.from({ length: 8 }, (_, i) => { const w = chs.map(c => trend.get(c.code)[i]), n = w.reduce((a, x) => a + x.total, 0); return n ? Math.round(w.reduce((a, x) => a + x.right, 0) / n * 100) : null; });
      const last = [...vals].reverse().find(v => v != null);
      return `<div class="sp"><div class="h"><span>${esc(name)}</span><b>${last == null ? '–' : last + '%'}</b></div>${R.chart(R.sparkline(vals))}</div>`;
    };
    const spark = `<div class="spark">${subs.map(t => line(t.name, t.chapters)).join('')}</div>${subs.filter(t => t.chapters.length > 1).map(t => `<details class="subch"><summary>${esc(t.name)} by chapter</summary><div class="spark">${t.chapters.map(c => line(c.code + ' ' + c.name, [c])).join('')}</div></details>`).join('')}`;

    // Questions per day (30 days)
    const last30 = Array.from({ length: 30 }, (_, i) => { const d = util.addDays(today, i - 29); return { day: d, n: days.get(d) || 0 }; });

    // Coverage
    const target = s.bankTarget, mods = subs.flatMap(t => t.modules), full = m => ms.get(m.code).count >= target, atTarget = mods.filter(full).length;
    const cov = subs.map(t => subject('cov', t, {
      meta: `${plural(sums.get(t.code).count, 'question')} · ${t.modules.filter(full).length} of ${t.modules.length} modules at ${target}+`,
      cls: m => full(m) ? 'a5' : ms.get(m.code).count ? 'some' : 'none', end: `<span class="hc none">${sums.get(t.code).count}</span>`,
      chapter: c => `<div class="cr"><div class="small"><b>${esc(c.code)}</b> ${esc(c.name)}</div><div class="mods">${c.modules.map(m => { const n = ms.get(m.code).count; return `<button type="button" class="m ${n >= target ? 'full' : ''} hc" data-fill="${esc(m.code)}" title="${esc(m.code + ' ' + m.name)}: ${n} of ${target}"><b>${esc(m.code)}</b><span class="num">${n}/${target}</span><span class="track"><span class="fill" data-w="${Math.min(100, n / target * 100)}"></span></span></button>`; }).join('')}</div></div>`,
      item: m => { const n = ms.get(m.code).count; return `<button type="button" class="mitem" data-fill="${esc(m.code)}" title="${esc(m.code + ' ' + m.name)}: ${n} of ${target}"><span class="hc ${n >= target ? 'a5' : 'none'}">${n}/${target}</span><span><small>${esc(m.code)}</small>${esc(m.name)}</span></button>`; }
    })).join('');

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
    const lm = atts.find(a => config.isMock(a.kind)), lastMock = lm ? { a: lm, sc: scoring.scoreAttempt(lm, tree) } : null;
    const hour = new Date().getHours(), hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const dateTxt = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const goalLeft = Math.max(0, s.dailyGoal - todayN);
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
        ${lastMock ? `<button type="button" class="tile" data-stat="mock" data-view="${esc(lastMock.a.id)}"><span class="k">Last mock</span><b class="num">${Math.round(lastMock.sc.pct)}<small>%</small></b><span class="s">${esc(lastMock.a.title)} · ${esc(new Date(lastMock.a.created).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }))}</span></button>`
          : `<button type="button" class="tile" data-stat="mock" data-go="mocks"><span class="k">Last mock</span><b class="num">–</b><span class="s">No mock yet. Pick a subject</span></button>`}
        ${readyTile(readyNow())}
      </div>
      <div class="cols dash">
        <section class="sheet"><div class="sh"><h3>Module heatmap</h3><span class="small mute">Your ten subjects. Open one to see and drill its modules.</span></div><div class="heat">${heat}</div>
          <div class="keyrow"><span class="hc a1">&lt;50%</span><span class="hc a2">50–59</span><span class="hc a3">60–69</span><span class="hc a4">70–84</span><span class="hc a5">85+</span><span class="hc none">no answers</span><span class="hc locked">not studied</span></div></section>
        <div class="stack">
          <section class="sheet"><h3>Focus next</h3>${weakHTML}</section>
          <section class="sheet"><h3>Why I miss, last 4 weeks</h3>${mixHTML}</section>
          <section class="sheet"><h3>Formula speed</h3>${fxHTML}</section>
        </div>
      </div>
      <section class="sheet insights"><div class="sh"><h3>Progress</h3><div class="tabseg" role="tablist" aria-label="Progress charts">
          <button type="button" role="tab" data-ins="trend" aria-selected="true">Accuracy trend</button><button type="button" role="tab" data-ins="days" aria-selected="false">Questions per day</button><button type="button" role="tab" data-ins="cov" aria-selected="false">Bank coverage</button></div></div>
        <div data-pane="trend">${spark}<p class="small mute">Last 8 weeks by subject. Dashed line: 70% practice target.</p></div>
        <div data-pane="days" hidden>${R.chart(R.dayBars(last30, s.dailyGoal))}<p class="small mute">Last 30 days. Dashed line: your daily goal of ${s.dailyGoal}; blue bars met it.</p></div>
        <div data-pane="cov" hidden><p class="small">${atTarget} of ${mods.length} modules have ${target}+ questions; ${qs.length} questions in the bank. Open a subject, then click a module to ask Claude for more.</p><div class="cov">${cov}</div></div>
      </section>`;
    R.mountCharts(view);
    App.cleanup = R.unmountCharts;

    // Remember which subjects are open (toggle doesn't bubble, so listen on the way down)
    view.addEventListener('toggle', e => {
      const k = e.target.dataset && e.target.dataset.subj; if (!k || open.has(k) === e.target.open) return;
      if (e.target.open) open.add(k); else open.delete(k);
      App.saveSettings({ openSubjects: [...open] });
    }, true);
    view.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.ins) {
        view.querySelectorAll('[data-ins]').forEach(b => b.setAttribute('aria-selected', String(b === t)));
        view.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== t.dataset.ins; });
      } else if (t.hasAttribute('data-ready')) readyDialog();
      else if (t.dataset.fxgo) App.go('formulas', { mode: 'drill', pool: t.dataset.fxgo });
      else if (t.dataset.go) App.go(t.dataset.go);
      else if (t.dataset.view) App.go('results', { id: t.dataset.view });
      else if (t.dataset.drillsub) App.go('drill', { topic: t.dataset.drillsub });
      else if (t.dataset.drill) App.go(ms.get(t.dataset.drill).count ? 'drill' : 'import', ms.get(t.dataset.drill).count ? { modules: [t.dataset.drill] } : { module: t.dataset.drill });
      else if (t.dataset.weak) App.startDrill({ scope: { type: 'modules', modules: [t.dataset.weak] }, count: 10, order: 'weakest', diff: 'any', timer: false, reveal: 'each', title: 'Weak spot: ' + App.moduleLabel(t.dataset.weak) });
      else if (t.dataset.fill) App.go('import', { module: t.dataset.fill });
      else if (t.hasAttribute('data-resume')) App.resumeSession();
      else if (t.hasAttribute('data-discard')) { if (await App.confirm('Discard this session?', 'Your answers in it will not be saved to your history.', 'Discard', true)) { await App.clearSession(); App.go('dashboard'); } }
    });
  };
})();
