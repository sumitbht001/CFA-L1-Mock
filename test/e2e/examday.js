// Click-through of exam-day mode and what came with it. Same rules and usage as clickthrough.js, with its own data folder, so the
// two can run side by side: node test/e2e/examday.js "<path to CFA L1 Mock.exe or electron>" [appDir when using plain electron]
const { _electron } = require('playwright');
const fs = require('fs'), path = require('path');
const EXE = process.argv[2], APPDIR = process.argv[3];
const BASE = process.env.E2E_OUT || path.join(require('os').tmpdir(), 'cfa-l1-mock-e2e-examday'), DATA = BASE + '/data', SHOTS = BASE + '/shots';
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log(ok ? 'PASS' : 'FAIL', name, detail != null ? '— ' + detail : ''); };
async function launch() {
  const app = await _electron.launch({ executablePath: EXE, args: (APPDIR ? [APPDIR] : []).concat(['--no-sandbox']), env: { ...process.env, CFA_L1_MOCK_DATA_DIR: DATA, CFA_TEST_NO_CONFIRM: '1', CFA_TIME_SCALE: '30' } });
  const win = await app.firstWindow(); win.errors = [];
  win.on('console', m => { if (m.type() === 'error') win.errors.push(m.text()); }); win.on('pageerror', e => win.errors.push('pageerror: ' + e.message));
  await win.waitForFunction(() => window.__cfaReady === true, null, { timeout: 20000 });
  return { app, win };
}

(async () => {
  fs.rmSync(DATA, { recursive: true, force: true }); fs.rmSync(SHOTS, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true });
  let { app, win } = await launch();
  const shot = name => win.screenshot({ path: `${SHOTS}/${name}.png` });
  const S = f => win.evaluate(f), text = sel => win.textContent(sel), click = sel => win.click(sel);
  const dlg = async v => { await win.waitForSelector('#dlg[open]'); await click(`#dlg button[value="${v}"]`); };
  /** Drag the mouse over letters a..b of an element's text. */
  const drag = async (sel, a, b) => {
    const p = await win.evaluate(([sel, a, b]) => { const el = document.querySelector(sel), w = document.createTreeWalker(el, 4); let n, at = 0; const pos = i => { const r = document.createRange(); w.currentNode = el; at = 0; while ((n = w.nextNode())) { if (i < at + n.data.length) { r.setStart(n, i - at); r.setEnd(n, i - at + 1); const q = r.getBoundingClientRect(); return [q.left + 1, q.top + q.height / 2, q.right - 1]; } at += n.data.length; } }; const x = pos(a), y = pos(b - 1); return { x0: x[0], y0: x[1], x1: y[2], y1: y[1] }; }, [sel, a, b]);
    await win.mouse.move(p.x0, p.y0); await win.mouse.down(); await win.mouse.move((p.x0 + p.x1) / 2, p.y1, { steps: 3 }); await win.mouse.move(p.x1 + 1, p.y1, { steps: 3 }); await win.mouse.up();
  };

  // ---------------------------------------------------------------- the ways in
  await click('.tabs button[data-route=mocks]');
  check('exam day: locked until all ten topics are on, and says what to do instead', await S(() => document.querySelector('[data-examday]').disabled && /subject mock can use the same screen/.test(document.querySelector('[data-card=examday]').textContent)));
  await S(async () => {
    App.settings().topics.forEach(t => { t.active = true; }); await App.saveSettings({ theme: 'dark' }); App.applyTheme('dark');
    await App.putQuestions(CFA.config.modules(App.settings().tree).flatMap((m, k) => Array.from({ length: 6 }, (_, i) => ({ id: 'x-' + m.code + '-' + i, topic: m.topic, module: m.code, los: 'Secret outcome ' + m.code, diff: 'exam', q: `Invented question ${k}-${i}: an analyst compares two bonds & asks which <b>statement</b> is most accurate?`, A: 'The first one is correct.', B: 'The second one is correct.', C: 'Neither one is correct.', ans: 'ABC'[(k + i) % 3], why: 'because', wrong: {}, created: k * 100 + i }))));
    App.go('mocks');
  });
  await shot('01-mocks-page');
  await click('#mockForm label:has(input[name=topic][value=ECO])'); await click('#mockForm label:has(input[name=screen][value=exam])');
  await click('#mockForm [data-savesub]'); await win.waitForSelector('#dlg[open]'); await dlg('ok');
  await win.waitForSelector('[data-runcfg]');
  check('exam-day screen: a saved subject setup remembers it', /Economics mock · exam-day screen/.test(await text('#view')));
  await click('[data-runcfg]'); await dlg('start'); await win.waitForSelector('.xd-intro');
  check('exam-day screen: a subject mock starts with the introduction, no pledge, no subject code', await S(() => !document.querySelector('[data-pledge]') && !document.querySelector('[data-start]').disabled && App.data.session.stage === 'intro' && App.data.session.kind === 'subject'));
  await click('[data-notnow]'); await win.waitForSelector('#mockForm'); await win.waitForTimeout(300);
  const gone = await S(async () => ({ route: App.route, session: !!App.data.session, stored: !!(await CFA.db.getKV('session')), cls: document.body.className, full: await window.api.isFullScreen() }));
  check('exam-day screen: "Not now" leaves nothing behind', gone.route === 'mocks' && !gone.session && !gone.stored && !/exam/.test(gone.cls) && !gone.full, JSON.stringify(gone));

  // ---------------------------------------------------------------- introduction and first questions
  await click('[data-examday]'); await win.waitForSelector('#dlg[open]');
  check('exam day: the start screen says the clock waits', /clock starts when you press Start/.test(await text('#dlg')) && /Exam day: ready/.test(await text('#dlg')));
  await dlg('start'); await win.waitForSelector('.xd-intro');
  await win.waitForTimeout(700);
  check('exam day: the introduction is not timed and wants the pledge first', await S(() => document.querySelector('[data-start]').disabled && App.data.session.parts[0].remainingMs === 135 * 60000 && App.data.session.parts.length === 2));
  await shot('02-introduction');
  await click('.xd-pledge'); await win.dblclick('[data-start]'); await win.waitForSelector('.xd-stem');
  check('exam day: a double-click on Start does not skip question 1', await S(() => App.data.session.idx === 0));
  const plain = await S(() => { const t = document.querySelector('.xd').innerText, q = App.data.session.items[0].q; return { code: t.includes(q.module), los: /Secret outcome/.test(t), pace: /pace/i.test(t), conf: /sure/i.test(t), sub: CFA.config.subjects(App.settings()).some(x => t.includes(x.name)), bg: getComputedStyle(document.querySelector('.xd')).backgroundColor, body: getComputedStyle(document.body).backgroundColor, html: /<b>statement<\/b>/.test(t) }; });
  check('exam day: no subject, outcome, pace or confidence on the screen', !plain.code && !plain.los && !plain.pace && !plain.conf && !plain.sub, JSON.stringify(plain));
  check('exam day: always a white screen, also with the dark theme; question text stays text', plain.bg === 'rgb(255, 255, 255)' && plain.body === 'rgb(255, 255, 255)' && plain.html);
  await win.keyboard.press('a'); await win.keyboard.press('ArrowRight');
  check('exam day: shortcut keys do nothing', await S(() => !App.data.session.items[0].ans && App.data.session.idx === 0));
  await click('.xd-opt[data-opt=B]');
  await win.click('.xd-opt[data-opt=C]', { button: 'right' });
  check('exam day: click answers, right-click crosses out', await S(() => App.data.session.items[0].ans === 'B' && document.querySelector('.xd-opt.on').dataset.opt === 'B' && document.querySelector('.xd-opt.struck').dataset.opt === 'C'));
  await click('.xd-opt[data-opt=B]'); await win.keyboard.press('ArrowRight'); await win.keyboard.press('ArrowUp');
  check('exam day: arrow keys never change an answer', await S(() => App.data.session.items[0].ans === 'B' && App.data.session.idx === 0));

  // ---------------------------------------------------------------- highlighter
  const stem = await text('.xd-stem'), from = stem.indexOf('two bonds'), to = from + 'two bonds & asks'.length;
  check('exam day: Highlight waits for a selection', await S(() => document.querySelector('[data-pen]').disabled));
  await drag('.xd-stem', from, to); await click('[data-pen]');
  const m1 = await S(() => [...document.querySelectorAll('.xd-stem mark')].map(m => m.textContent).join('|'));
  check('exam day: dragging over text and pressing Highlight marks exactly that text', m1 === 'two bonds & asks' && (await text('.xd-stem')) === stem, m1);
  await drag('.xd-opt[data-opt=A] .ot', 4, 13);
  check('exam day: dragging over a choice does not answer it', await S(() => App.data.session.items[0].ans === 'B'));
  await click('[data-pen]');
  await shot('03-question');
  await drag('.xd-stem', from + 4, from + 9); await click('[data-pen]');
  const m2 = await S(() => [...document.querySelectorAll('.xd-stem mark')].map(m => m.textContent).join('|'));
  check('exam day: highlighting marked text again clears it', m2 === 'two | & asks', m2);

  // ---------------------------------------------------------------- flag and question list
  await click('[data-flag]'); await click('[data-next]'); await click('[data-next]'); await click('.xd-opt[data-opt=A]');
  await click('.xd-foot [data-list]');
  const cnt = await S(() => [...document.querySelectorAll('.xd-filt button')].map(b => b.textContent.trim()).join(', '));
  check('exam day: the question list counts', cnt === 'All 90, Unanswered 88, Answered 2, Flagged 1', cnt);
  await shot('04-question-list');
  await click('.xd-filt [data-filter=flag]');
  check('exam day: the Flagged filter shows only the flagged one', (await S(() => [...document.querySelectorAll('.xd-nums button')].map(b => b.textContent).join())) === '1');
  await click('.xd-nums button');
  check('exam day: choosing a question in the list goes there and closes it', await S(() => App.data.session.idx === 0 && !document.querySelector('.xd-list')));

  // ---------------------------------------------------------------- close the app in the middle, then resume
  await win.waitForTimeout(300);
  const left = await S(() => App.data.session.parts[0].remainingMs);
  await app.close(); ({ app, win } = await launch());
  check('exam day: offered again after reopening', /Exam day is still open: 2 of 180 answered/.test(await text('.banner')));
  await click('[data-resume]'); await win.waitForSelector('.xd-stem');
  const back = await S(() => { const s = App.data.session, it = s.items[0]; return { rem: s.parts[0].remainingMs, ok: it.ans === 'B' && it.flagged && it.struck.join() === 'C' && document.querySelectorAll('.xd-stem mark').length === 2 && document.querySelectorAll('.xd-opt mark').length === 1 }; });
  check('exam day: answers, flag, cross-out, highlights and clock come back', back.ok && back.rem <= left && back.rem > left - 120000, `${Math.round(left / 1000)} s left before, ${Math.round(back.rem / 1000)} s after`);

  // ---------------------------------------------------------------- finish session 1, break, session 2, time runs out
  await click('[data-finish]'); await win.waitForSelector('#dlg[open]');
  const ask = await text('#dlg');
  check('exam day: finishing asks first and says what is open', /88 questions unanswered/.test(ask) && /1 question still flagged/.test(ask) && /cannot come back/.test(ask), ask.replace(/\s+/g, ' ').slice(0, 160));
  await shot('05-finish-question');
  await dlg('cancel');
  check('exam day: "Keep working" goes on', await S(() => App.data.session.part === 0 && App.data.session.stage === 'run'));
  await click('[data-finish]'); await dlg('ok'); await win.waitForSelector('#brc');
  const b0 = await text('#brc'); await win.waitForTimeout(400);
  check('exam day: the break counts down', (await text('#brc')) !== b0 && /Optional break/.test(await text('.xd')), b0);
  await shot('06-break');
  await click('[data-start]'); await win.waitForSelector('.xd-stem');
  const p2 = await S(() => { const s = App.data.session, t = new Set(s.items.slice(s.parts[1].from, s.parts[1].to).map(i => i.q.topic)); return { head: document.querySelector('.xd-top').innerText.replace(/\s+/g, ' '), prev: document.querySelector('[data-prev]').disabled, topics: [...t].join() }; });
  check('exam day: session 2 starts at its own question 1, with no way back', /Session 2 of 2 · Question 1 of 90/.test(p2.head) && p2.prev && p2.topics === 'EQ,FI,DER,ALT,PM', JSON.stringify(p2));
  await click('.xd-opt[data-opt=A]');
  // leave five seconds on the clock, then let time run out while the finish question is open
  await S(() => { App.go('dashboard'); App.data.session.parts[1].remainingMs = 60000; App.resumeSession(); });
  await win.waitForSelector('.xd-stem');
  check('exam day: the clock turns to its warning colour near the end', await S(() => document.querySelector('.xd-time').classList.contains('low')));
  await click('[data-finish]'); await win.waitForSelector('#dlg[open]');
  await win.waitForFunction(() => App.route === 'results', null, { timeout: 20000 }); await win.waitForSelector('.score');
  const end = await S(async () => ({ dlg: document.querySelector('#dlg').open, cls: document.body.className, full: await window.api.isFullScreen(), a: App.data.attempts[0], head: document.querySelector('.page-h').innerText, ses: App.data.session }));
  check('exam day: at zero it submits by itself, closes the question and shows the result', !end.dlg && !/exam/.test(end.cls) && !end.full && !end.ses && end.a.autoSubmitted && end.a.kind === 'full' && end.a.items.length === 180 && end.a.items.filter(i => i.ans).length === 3 && /exam-day screen/.test(end.head), end.head.replace(/\s+/g, ' ').slice(0, 140));
  await shot('07-result');
  check('exam day: back in the dark theme afterwards', await S(() => getComputedStyle(document.body).backgroundColor !== 'rgb(255, 255, 255)'));
  // ---------------------------------------------------------------- smooth scrolling: no live blur on what scrolls
  const blur = {}; for (const r of ['dashboard', 'mocks', 'bank', 'mistakes', 'settings', 'formulas']) { await win.evaluate(r => App.go(r), r); await win.waitForTimeout(250); blur[r] = await S(() => [...document.querySelectorAll('#view *')].filter(e => getComputedStyle(e).backdropFilter !== 'none').length); }
  check('scrolling: no live blur on anything that scrolls; the sidebar keeps its glass', Object.values(blur).every(n => n === 0) && await S(() => getComputedStyle(document.querySelector('.top')).backdropFilter.includes('blur')), JSON.stringify(blur));

  // ---------------------------------------------------------------- question checks
  await S(async () => {
    await App.deleteQuestions(App.data.questions.map(q => q.id));
    const base = { topic: 'QM', module: '1.0.6', los: '', diff: 'exam', wrong: {}, keys: '', source: '', note: '', flagged: false, reported: false };
    const mk = (id, o) => Object.assign({ id, created: 1 }, base, o);
    await App.putQuestions([
      mk('ok', { q: 'At 7%, 2,000 a year for 10 years is worth closest to:', A: '14,047', B: '15,030', C: '20,000', ans: 'A', why: 'PV = 2,000 × 7.02358 = 14,047.16 for an ordinary annuity.' }),
      mk('badkey', { q: 'At 8%, 1,000 a year for 5 years is worth closest to:', A: '3,993', B: '4,312', C: '5,000', ans: 'B', why: 'PV = 1,000 × 3.99271 = 3,992.71 for an ordinary annuity.' }),
      mk('thin', { q: 'Which measure is most affected by <img src=x onerror=alert(1)> outliers?', A: 'The mean', B: 'The median', C: 'The mode', ans: 'A', why: 'By definition.' })]);
    App.go('bank');
  });
  await win.waitForSelector('.qkinds');
  const qc = await S(() => ({ head: document.querySelector('#qc').innerText.replace(/\s+/g, ' '), rows: [...document.querySelectorAll('#bl>li')].map(l => [l.querySelector('[data-edit]').dataset.edit, l.querySelectorAll('.qrem li').length]).join('|') }));
  check('checks: the Bank says how many need a look and why, and leaves the good one alone', /2 questions of 3 need a look/.test(qc.head) && /The key may be wrong 1/.test(qc.head) && /Something is missing or mixed up 1/.test(qc.head) && /cannot tell whether the finance is right/.test(qc.head) && qc.rows === 'ok,0|badkey,1|thin,1', JSON.stringify(qc));
  await click('[data-look=key]');
  check('checks: a group shows only its questions, with the reason', (await S(() => document.querySelectorAll('#bl>li').length)) === 1 && /gives the number in A \(3,993\) and never the one in B/.test(await text('#bl .qrem')) && await S(() => document.querySelector('#bf').status.value === 'look:key'));
  await shot('08-question-checks');
  await click('[data-edit=badkey]'); await win.waitForSelector('#e_ans'); await win.selectOption('#e_ans', 'A'); await dlg('ok');
  await win.waitForFunction(() => /1 question of 3 needs a look/.test(document.querySelector('#qc').innerText));
  check('checks: correcting the key clears the remark', await S(() => App.qById('badkey').ans === 'A' && !App.quality().byId.has('badkey')));
  await click('#bf [data-reset]'); await win.waitForSelector('[data-fine=thin]'); await click('[data-fine=thin]');
  await win.waitForFunction(() => /Nothing stands out/.test(document.querySelector('#qc').innerText));
  const keep = await S(async () => { const q = (await CFA.db.getAll('questions')).find(q => q.id === 'thin'); const e = (App.go('bank'), 0); return { saved: CFA.quality.isChecked(q), pack: CFA.parser.packText([q]).includes('checked') }; });
  check('checks: "Looks fine" is saved with the question, and stays out of shared files', keep.saved && !keep.pack, JSON.stringify(keep));
  await win.waitForSelector('[data-edit=thin]'); await click('[data-edit=thin]'); await win.waitForSelector('#e_ans');
  const tick = await S(() => document.querySelector('#e_chk').checked); await win.selectOption('#e_ans', 'B'); await dlg('ok'); await win.waitForFunction(() => App.qById('thin').ans === 'B');
  check('checks: another key takes the "checked" tick away', tick && await S(() => !CFA.quality.isChecked(App.qById('thin'))));
  check('checks: a reported question that is deleted stays out of readiness', await S(async () => {
    const q = App.qById('thin'), at = Date.now(); q.reported = true; await App.putQuestions([q]);
    App.data.attempts = [{ id: 'att-thin', kind: 'quant', timed: true, title: 'x', created: at, finished: at, items: [{ qid: 'thin', q: { id: 'thin', module: q.module, topic: 'QM', q: q.q, A: q.A, B: q.B, C: q.C, ans: 'A' }, ans: 'A' }] }, ...App.data.attempts];
    await App.deleteQuestions(['thin']);
    const kept = (await CFA.db.getAll('attempts')).find(a => a.id === 'att-thin'); App.data.attempts = App.data.attempts.filter(a => a.id !== 'att-thin'); await CFA.db.delMany('attempts', ['att-thin']);
    return kept.items[0].q.reported === true;
  }));
  await S(() => App.go('import')); await win.waitForSelector('#paste');
  await win.fill('#paste', JSON.stringify({ module: '1.0.6', q: 'At 5%, 100 a year for 3 years is worth closest to:', A: '272', B: '286', C: '300', ans: 'C', why: 'PV = 100 × 2.72325 = 272.32 for an ordinary annuity.' }));
  await click('[data-preview]'); await win.waitForSelector('#pv .odd');
  check('checks: the import preview warns before saving', /1 question needs a look/.test(await text('#pv')) && /gives the number in A \(272\)/.test(await text('#pv .odd')));
  await shot('08b-import-remark');

  // ---------------------------------------------------------------- colour themes
  await click('.tabs button[data-route=settings]'); await win.waitForSelector('[name=accent]', { state: 'attached' });
  const look = () => S(() => { const r = document.documentElement, c = v => { const d = document.createElement('i'); d.style.color = v; document.body.append(d); const x = getComputedStyle(d).color; d.remove(); return x; }; return { acc: r.dataset.accent || '', coral: c('var(--coral)'), good: c('var(--good)'), pen: c('var(--pen)'), bad: c('var(--bad)'), form: c('var(--form)') }; });
  const c0 = await look();
  check('colour: coral is the default, right is the blue pen and wrong is coral', c0.acc === '' && c0.coral === 'rgb(242, 105, 75)' && c0.good === c0.pen && c0.bad === c0.form && await S(() => document.querySelector('[name=accent][value=coral]').checked), JSON.stringify(c0));
  await click('label:has([name=accent][value=blue])'); await win.waitForFunction(() => document.documentElement.dataset.accent === 'blue');
  const c1 = await look();
  const [r, g, b] = c1.good.match(/\d+/g).map(Number), [r2, g2, b2] = c1.bad.match(/\d+/g).map(Number), [r3, , b3] = c1.coral.match(/\d+/g).map(Number);
  check('colour: in Blue the accent is blue, right is green and wrong is red', b3 > r3 && g > r && g > b && r2 > g2 && r2 > b2, JSON.stringify(c1));
  await shot('08-settings-blue');
  await win.waitForTimeout(300); await app.close(); ({ app, win } = await launch());
  check('colour: still blue after reopening, and set before the first paint', await S(() => document.documentElement.dataset.accent === 'blue' && App.settings().accent === 'blue' && JSON.parse(localStorage.getItem('look')).accent === 'blue' && [...document.head.children].findIndex(e => /look\.js/.test(e.src || '')) > 0));
  await shot('09-home-blue');
  await S(async () => { await App.saveSettings({ accent: 'coral' }); App.applyTheme(App.settings().theme); });
  check('colour: back to coral', (await look()).coral === c0.coral);
  check('no console errors', !win.errors.length, win.errors.join(' | '));
  await app.close();
  const bad = results.filter(x => !x).length; console.log(`\n${results.length - bad}/${results.length} checks passed`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
