// Click-through of the app: drill, import with a broken line, a Quant mock that times out, backup and restore,
// dashboard, resume after reopening, full-mock break, module rename, single instance.
// 1.1: logo, tagging misses (results and in a drill), the mistake log and its drill, strike-out in drills and
// mocks (surviving moves, the review screen and a restart), question packs out and into a fresh data folder.
// 1.2: the Formulas tab (calculator, Excel copy, BA steps, workbench, speed drill, reconciler) and its links
// with questions (formula chips on solutions, the popup, practising a formula's questions, mistakes, dashboard).
// Optional; needs Playwright (npm i -D playwright). It uses its own data folder, never your real data.
// Usage: node test/e2e/clickthrough.js "<path to CFA L1 Mock.exe or electron>" [appDir when using plain electron]
const { _electron } = require('playwright');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const fixture = require('./fixture.js');
const EXE = process.argv[2], APPDIR = process.argv[3];
const BASE = process.env.E2E_OUT || path.join(require('os').tmpdir(), 'cfa-l1-mock-e2e'), DATA = BASE + '/data', SHOTS = BASE + '/shots';
const env = { ...process.env, CFA_L1_MOCK_DATA_DIR: DATA, CFA_TEST_NO_CONFIRM: '1', CFA_TIME_SCALE: '120' };
const log = (...a) => console.log('•', ...a);
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, detail != null ? '— ' + detail : ''); };

async function launch(extraEnv) {
  const args = (APPDIR ? [APPDIR] : []).concat(['--no-sandbox']);
  const app = await _electron.launch({ executablePath: EXE, args, env: Object.assign({}, env, extraEnv || {}) });
  const win = await app.firstWindow();
  win.errors = [];
  win.on('console', m => { if (m.type() === 'error') win.errors.push(m.text()); });
  win.on('pageerror', e => win.errors.push('pageerror: ' + e.message));
  await win.waitForFunction(() => window.__cfaReady === true, null, { timeout: 20000 });
  return { app, win };
}
const shot = (win, name, full) => win.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: !!full });
const route = win => win.evaluate(() => App.route);
const pickMock = async (win, topic) => { await win.click(`#mockForm label:has(input[name=topic][value=${topic}])`); await win.click('#mockForm [data-begin]'); };
const dlg = async (win, value) => { await win.waitForSelector('#dlg[open]'); await win.click(`#dlg button[value="${value}"]`); };

(async () => {
  fs.rmSync(DATA, { recursive: true, force: true }); fs.rmSync(SHOTS, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true });
  let { app, win } = await launch(); global.W = () => win;
  const info = await win.evaluate(() => App.info);
  log('app info', JSON.stringify(info));
  check('starts with 12 sample questions', (await win.evaluate(() => App.data.questions.length)) === 12);

  // ---------------------------------------------------------------- 1. 10-question drill
  await win.click('.tabs button[data-route=drill]');
  await win.waitForSelector('#drillForm');
  await win.click('#drillForm button[type=submit]');
  await win.waitForSelector('.bar h2');
  const n = await win.evaluate(() => App.data.session.items.length);
  check('drill has 10 questions', n === 10, n);
  const keys = await win.evaluate(() => App.data.session.items.map(i => i.q.ans));
  const wrongAt = new Set([2, 5, 8]);
  for (let i = 0; i < n; i++) {
    const L = wrongAt.has(i) ? (keys[i] === 'A' ? 'B' : 'A') : keys[i];
    if (i % 3 === 0) { // keyboard: letter then confidence
      await win.keyboard.press(L.toLowerCase()); await win.keyboard.press(i === 6 ? '3' : '1');
    } else {
      await win.click(`#q${i} label.opt:has(input[value="${L}"])`);
      await win.click(`#q${i} button[data-conf="${i === 4 ? 'guess' : i === 7 ? 'unsure' : 'sure'}"]`);
    }
    if (i === 4) { await win.locator('#q4').scrollIntoViewIfNeeded(); await shot(win, '01-drill-revealed'); }
  }
  const checked = await win.evaluate(() => App.data.session.items.filter(i => i.checked).length);
  check('drill: all 10 answered and revealed', checked === 10, checked);
  const saved = await win.evaluate(async () => (await window.CFA.db.getKV('session')).items.filter(i => i.ans).length);
  check('drill: session saved after every answer', saved === 10, saved);
  await win.click('.bar button[data-finish]');
  await win.waitForSelector('.score');
  const drillScore = await win.textContent('.score h3');
  check('drill: results show 7 of 10', /7 of 10 right/.test(drillScore), drillScore.trim().slice(0, 40));
  await shot(win, '02-drill-results');
  check('drill: guessed question went into review', (await win.evaluate(() => [...App.data.stats.values()].filter(s => s.box === 1).length)) === 5, 'box 1 = 3 wrong + 2 guessed');

  // ---------------------------------------------------------------- 2. import with a broken line
  await win.click('.tabs button[data-route=import]');
  await win.fill('#paste', fixture.text);
  await win.click('[data-preview]');
  await win.waitForSelector('#pv .sum');
  const sum = await win.textContent('#pv .sum');
  check('import preview counts', /20 ready to save/.test(sum) && /1 duplicate/.test(sum) && /1 error/.test(sum) && /1 unknown module/.test(sum), sum.replace(/\s+/g, ' '));
  const errText = await win.textContent('#pv [data-list=errors] li');
  check('import: broken line reported with its line number', /line 13/.test(errText) && /not closed/.test(errText), errText.replace(/\s+/g, ' ').trim());
  const sugg = await win.inputValue('select[data-remap="0"]');
  check('import: unknown module 1.4.9 suggests 1.4.3', sugg === '1.4.3', sugg);
  await shot(win, '03-import-preview', true);
  await win.click('[data-applyremap]');
  await win.waitForSelector('#pv .sum');
  check('import: remap applied', /21 ready to save/.test(await win.textContent('#pv .sum')));
  await win.click('[data-save]');
  await win.waitForSelector('[data-drillnew]');
  const qcount = await win.evaluate(() => App.data.questions.length);
  check('import: bank now has 33 questions', qcount === 33, qcount);
  const injected = await win.evaluate(() => document.querySelectorAll('#view script, #view img, #view iframe').length);
  check('import: no pasted text became HTML', injected === 0);
  const b1 = await win.evaluate(() => window.api.listBackups());
  check('import: automatic backup written', b1.some(b => /-import\.json$/.test(b.name)), b1.map(b => b.name).join(', '));

  // ---------------------------------------------------------------- 3. Quant mock that times out
  await win.click('.tabs button[data-route=mocks]');
  await pickMock(win, 'QM');
  await win.waitForSelector('#dlg[open]');
  await shot(win, '04-mock-shortfall');
  const dlgText = await win.textContent('#dlg');
  check('mock: shortfall shown before starting', /Short by/.test(dlgText), dlgText.match(/Short by \d+ questions?/) && dlgText.match(/Short by \d+ questions?/)[0]);
  await dlg(win, 'start');
  await win.waitForSelector('.exam-wrap');
  const mockN = await win.evaluate(() => App.data.session.items.length);
  check('mock: exam view, header hidden', await win.evaluate(() => document.body.classList.contains('exam') && getComputedStyle(document.querySelector('.top')).display === 'none'), mockN + ' questions');
  check('mock: no repeated questions', await win.evaluate(() => new Set(App.data.session.items.map(i => i.qid)).size === App.data.session.items.length));
  await win.keyboard.press('a'); await win.keyboard.press('1'); await win.keyboard.press('ArrowRight');
  await win.keyboard.press('b'); await win.keyboard.press('f'); await win.keyboard.press('ArrowRight');
  await win.keyboard.press('c'); await win.keyboard.press('3');
  await shot(win, '05-mock-exam-view');
  const st = await win.evaluate(() => { const s = App.data.session; return { a: s.items.filter(i => i.ans).length, f: s.items.filter(i => i.flagged).length, c: s.items.filter(i => i.conf).length, idx: s.idx }; });
  check('mock: keyboard answer / flag / move / confidence', st.a === 3 && st.f === 1 && st.c === 2 && st.idx === 2, JSON.stringify(st));
  check('mock: no explanations shown', (await win.locator('.ex, [data-act=claude]').count()) === 0);
  await win.click('[data-hide]');
  check('mock: timer can be hidden', await win.locator('.xclock').isHidden());
  await win.click('[data-hide]');
  await win.keyboard.press('Escape');
  check('mock: Esc does not leave the mock', (await route(win)) === 'session' && await win.evaluate(() => document.body.classList.contains('exam')));
  const fs1 = await win.evaluate(() => window.api.isFullScreen());
  log('full screen during mock:', fs1);
  await win.click('[data-review]');
  await win.waitForSelector('.review');
  const rv = await win.textContent('.review');
  check('mock: review screen warns that blanks score zero', /Unanswered questions score zero/.test(rv) && /no penalty for guessing/.test(rv));
  await shot(win, '06-mock-review');
  await win.click('[data-back]');
  const warn = await win.waitForSelector('.warnbar', { timeout: 30000 }).then(() => true).catch(() => false);
  if (warn) await shot(win, '07-mock-warning');
  check('mock: time warning appears', warn, warn ? await win.textContent('.warnbar').catch(() => '(gone)') : '');
  await win.waitForFunction(() => App.route === 'results', null, { timeout: 60000 });
  await win.waitForSelector('.score');
  const mockRes = await win.evaluate(() => App.data.attempts[0]);
  check('mock: auto-submitted at zero', mockRes.autoSubmitted === true && mockRes.kind === 'quant', `${mockRes.items.filter(i => i.ans).length} answered, used ${Math.round(mockRes.timeUsedMs / 1000)}s of ${Math.round(mockRes.timeLimitMs / 1000)}s (scaled)`);
  check('mock: left exam mode after submit', !(await win.evaluate(() => document.body.classList.contains('exam'))) && !(await win.evaluate(() => window.api.isFullScreen())));
  await shot(win, '08-mock-results', true);

  // ---------------------------------------------------------------- 4. backup and restore
  await win.click('.tabs button[data-route=settings]');
  await win.click('[data-backup]');
  await win.waitForFunction(() => [...document.querySelectorAll('#toast div')].some(d => /Backup written/.test(d.textContent)), null, { timeout: 10000 });
  await win.waitForTimeout(300);
  const manual = await win.evaluate(() => window.api.listBackups());
  check('backup: manual backup listed', manual.some(b => /-manual\.json$/.test(b.name)), manual.length + ' backups on disk');
  const before = await win.evaluate(() => ({ q: App.data.questions.length, a: App.data.attempts.length, s: App.data.stats.size }));
  // change things: remove the samples
  await win.click('.tabs button[data-route=bank]');
  await win.click('[data-rmsamples]'); await dlg(win, 'ok');
  await win.waitForFunction(() => App.data.questions.length === 21);
  check('backup: samples removed (21 left)', true);
  await win.click('.tabs button[data-route=settings]');
  await win.waitForSelector('[data-restore]');
  const target = await win.evaluate(() => [...document.querySelectorAll('[data-restore]')].find(b => /-manual\.json$/.test(b.dataset.restore)).dataset.restore);
  await shot(win, '09-settings-backups', true);
  await win.click(`[data-restore="${target}"]`);
  await win.waitForSelector('#dlg[open]');
  await dlg(win, 'ok');
  await win.waitForFunction(() => App.route === 'dashboard', null, { timeout: 10000 });
  const after = await win.evaluate(() => ({ q: App.data.questions.length, a: App.data.attempts.length, s: App.data.stats.size }));
  check('restore: data back to the backup', JSON.stringify(before) === JSON.stringify(after), `before ${JSON.stringify(before)} after ${JSON.stringify(after)}`);
  check('restore: safety backup written first', (await win.evaluate(() => window.api.listBackups())).some(b => /before-restore/.test(b.name)));

  // ---------------------------------------------------------------- 5. dashboard
  await win.waitForTimeout(400);
  await shot(win, '10-dashboard', true);
  const dash = await win.evaluate(() => { const stat = k => document.querySelector(`.tiles [data-stat=${k}]`).textContent.replace(/\s+/g, ' '); return { streak: stat('streak'), mock: stat('mock'), ready: stat('ready'), subjects: [...document.querySelectorAll('.heat .subj .sn b')].map(b => b.textContent), cells: document.querySelectorAll('.heat [data-drill]').length, scored: [...document.querySelectorAll('.heat [data-drill]')].filter(c => /%/.test(c.textContent)).length, due: stat('due') }; });
  check('dashboard: heatmap, streak, last mock, due and readiness render', dash.cells === 132 && dash.scored > 0 && /1 day/.test(dash.streak), JSON.stringify(dash));
  const TEN = 'Ethical and Professional Standards|Quantitative Methods|Economics|Financial Statement Analysis|Corporate Finance|Equity Investments|Fixed Income|Derivatives|Alternative Investments|Portfolio Management';
  check('dashboard: all ten subjects show, though only Quant has questions', dash.subjects.join('|') === TEN, dash.subjects.length);
  await win.click('.subj[data-subj="heat:QM"] > summary'); await win.click('.subj[data-subj="heat:FI"] > summary');
  await win.waitForFunction(() => (App.settings().openSubjects || []).length === 2);
  await shot(win, '10b-dashboard-open', true);
  await win.evaluate(() => { App.go('bank'); App.go('dashboard'); });
  check('dashboard: opened subjects stay open', await win.evaluate(() => [...document.querySelectorAll('.heat .subj[open]')].map(d => d.dataset.subj).join() === 'heat:QM,heat:FI'));
  check('dashboard: Quant opens by chapter, Fixed Income by module name', await win.evaluate(() => document.querySelectorAll('[data-subj="heat:QM"] .hrow').length === 12 && /Credit Risk/.test(document.querySelector('[data-subj="heat:FI"] [data-drill="FI-1.14"]').textContent)));
  await win.click('[data-subj="heat:FI"] [data-drill="FI-1.14"]');
  check('dashboard: a module without questions goes to Ask Claude for that module', (await route(win)) === 'import' && (await win.inputValue('#akMod')) === 'FI-1.14');
  await win.click('.tabs button[data-route=dashboard]');
  await win.click('[data-drillsub=QM]');
  const picks = () => win.evaluate(() => ({ subs: [...document.querySelectorAll('#chBox .sj')].map(x => x.querySelector('.sjh .chk b').textContent), on: [...document.querySelectorAll('#chBox input[name=ch]:checked')].map(i => i.value).length, dash: document.querySelector('#chBox [value=QM]').indeterminate, all: document.querySelector('#chBox [value=QM]').checked, tag: document.querySelector('#chBox [data-topic=QM] [data-picked]').textContent, avail: document.querySelector('#avail').textContent }));
  let pk = await picks();
  check('drill: all ten subjects listed, and "Drill Quantitative Methods" picks all of it', pk.subs.join('|') === TEN && pk.on === 12 && pk.all && pk.tag === '12 of 12 chapters', JSON.stringify(pk));
  await win.click('#chBox [data-topic=QM] [data-exp]');
  await win.click('#chBox label:has(input[value="1.4"])');
  pk = await picks();
  check('drill: unticking a chapter shows the subject as partly picked', pk.on === 11 && pk.dash && !pk.all && pk.tag === '11 of 12 chapters', JSON.stringify(pk));
  await shot(win, '10c-drill-subjects', true);
  await win.click('#chBox label:has(input[value=QM])');
  pk = await picks();
  check('drill: the subject box ticks everything inside it', pk.on === 12 && pk.all && !pk.dash, JSON.stringify(pk));
  await win.click('label:has(input[name=scope][value=modules])');
  await win.click('#modBox [data-topic=QM] [data-exp]'); await win.click('#modBox label:has(input[value="1.0.2"])');
  check('drill: modules sit inside their subject', await win.evaluate(() => document.querySelectorAll('#modBox .sj').length === 10 && document.querySelector('#modBox [data-topic=QM] [data-picked]').textContent === '1 of 41 modules' && document.querySelectorAll('#modBox [data-topic=ETH] input[name=mod]').length === 10));
  await shot(win, '10d-drill-modules', true);

  // ---------------------------------------------------------------- 6. resume after closing the app
  await win.click('.tabs button[data-route=drill]');
  await win.click('#drillForm button[type=submit]');
  await win.waitForSelector('.bar h2');
  const k0 = await win.evaluate(() => App.data.session.items[0].q.ans);
  await win.click(`#q0 label.opt:has(input[value="${k0}"])`); await win.click('#q0 button[data-check]');
  const reviewTitle = await win.evaluate(() => App.data.session.title);
  await win.waitForTimeout(300);
  await app.close();
  ({ app, win } = await launch());
  const banner = await win.locator('[data-resume]').count();
  check('resume: open session offered after reopening', banner === 1, reviewTitle);
  await shot(win, '11-resume-banner');
  await win.click('[data-resume]');
  await win.waitForSelector('.bar h2');
  check('resume: answer kept', await win.evaluate(() => App.data.session.items[0].checked === true));

  await win.click('.bar button[data-leave]');
  // ---------------------------------------------------------------- 7. full-mock engine: two sessions with a break
  check('full mock disabled until all ten topics are active', await win.evaluate(() => { App.go('mocks'); return document.querySelector('[data-mock=full]').disabled; }));
  await win.evaluate(async () => { await App.clearSession(); const qs = App.data.questions.slice(0, 6); await App.newSession({ kind: 'full', title: 'Full mock', view: 'exam', reveal: 'end', timed: true, parts: [{ from: 0, to: 3, totalMs: 270000 }, { from: 3, to: 6, totalMs: 270000 }], questions: qs, config: { breakOn: true } }); });
  await win.waitForSelector('.exam-wrap');
  await win.keyboard.press('a'); await win.click('[data-review]'); await win.click('[data-end]');
  await win.waitForSelector('.breakbox #brc');
  await shot(win, '12-full-mock-break');
  check('full mock: break screen with a running break timer', /Optional break/.test(await win.textContent('.breakbox')));
  await win.click('[data-nextpart]');
  await win.waitForSelector('.exam-wrap');
  const nav2 = await win.evaluate(() => [...document.querySelectorAll('.navgrid button')].map(b => b.textContent).join(','));
  check('full mock: session 2 navigator shows only its own questions', nav2 === '1,2,3' && /Session 2 of 2/.test(await win.textContent('.xbar')), nav2);
  await win.keyboard.press('b'); await win.click('[data-review]'); await win.click('[data-end]');
  await win.waitForSelector('.score');
  check('full mock: both sessions scored together', await win.evaluate(() => App.data.attempts[0].kind === 'full' && App.data.attempts[0].items.length === 6 && App.data.attempts[0].items.filter(i => i.ans).length === 2));

  // a whole full mock from the start screen: which subjects land in which session (invented questions, held in memory only)
  await win.evaluate(() => {
    const keep = window.__keep = { qs: App.data.questions, topics: App.settings().topics.map(t => t.active) };
    App.settings().topics.forEach(t => { t.active = true; });
    App.data.questions = CFA.config.modules(App.settings().tree).flatMap(m => Array.from({ length: 12 }, (_, i) => ({ id: 'full-' + m.code + '-' + i, topic: m.topic, module: m.code, diff: 'exam', q: m.code + ' question ' + i, A: 'one', B: 'two', C: 'three', ans: 'A', why: 'because' })));
    App.go('mocks');
  });
  await shot(win, '12b-full-mock-card', true);
  await win.click('[data-mock=full]'); await win.waitForSelector('#dlg[open]');
  const fullText = await win.evaluate(() => [...document.querySelectorAll('#dlg [data-sess]')].map(p => p.textContent).join(' | '));
  check('full mock: the start screen lists each session with its own five subjects', /^Session 1: 90 questions\. Ethical[^|]* 22, Quant[^|]* 21, Eco[^|]* 13, Fin[^|]* 21, Corp[^|]* 13\. \| Session 2: 90 questions\. Equit[^|]* 23, Fixed[^|]* 23, Deriv[^|]* 13, Alt[^|]* 13, Port[^|]* 18\.$/.test(fullText), fullText);
  await shot(win, '12c-full-mock-start');
  await dlg(win, 'start'); await win.waitForSelector('.exam-wrap');
  const halves = await win.evaluate(() => { const s = App.data.session; return s.parts.map(p => [p.to - p.from, p.totalMs / 60000, [...new Set(s.items.slice(p.from, p.to).map(i => i.q.topic))].join()].join(':')).join(' '); });
  check('full mock: 90 questions and 135 minutes a session, and no subject in both', halves === '90:135:ETH,QM,ECO,FSA,CF 90:135:EQ,FI,DER,ALT,PM', halves);
  // no questions at all for session 1: one session, not an empty first one
  await win.evaluate(async () => { await App.clearSession(); App.data.questions = App.data.questions.filter(q => ['EQ', 'FI', 'DER', 'ALT', 'PM'].includes(q.topic)); App.go('mocks'); });
  await win.click('[data-mock=full]'); await win.waitForSelector('#dlg[open]'); await dlg(win, 'start'); await win.waitForSelector('.exam-wrap');
  check('full mock: with nothing for session 1 it runs session 2 alone', await win.evaluate(() => { const s = App.data.session; return s.parts.length === 1 && s.parts[0].to === 90 && s.items[0].q.topic === 'EQ' && /Question 1 of 90/.test(document.querySelector('.xbar').textContent); }));
  await win.evaluate(async () => { await App.clearSession(); App.data.questions = window.__keep.qs; App.settings().topics.forEach((t, i) => { t.active = window.__keep.topics[i]; }); delete window.__keep; window.api.setFullScreen(false); App.go('mocks'); });

  // ---------------------------------------------------------------- 7b. readiness: a range, and a page that explains it (invented results, in memory only)
  await win.evaluate(() => App.go('dashboard'));
  const tile0 = await win.textContent('.tile[data-stat=ready]');
  await win.click('.tile[data-stat=ready]'); await win.waitForSelector('#dlg[open]');
  check('readiness: no range from drills and unfinished mocks, and it says why', /–/.test(tile0) && !/%/.test(tile0) && /No range yet/.test(await win.textContent('#dlg')) && /Left out: .*drills and reviews/.test(await win.textContent('#dlg')), tile0.trim());
  await shot(win, '12d-readiness-none');
  await win.click('#dlg button[value=cancel]');
  await win.evaluate(() => {
    window.__atts = App.data.attempts; const s = App.settings(), n = { ETH: 22, QM: 21, ECO: 13, FSA: 21, CF: 13, EQ: 23, FI: 23, DER: 13, ALT: 13, PM: 18 }, right = { ETH: 17, QM: 17, ECO: 8, FSA: 13, CF: 10, EQ: 17, FI: 14, DER: 8, ALT: 9, PM: 14 };
    const items = s.topics.flatMap(t => Array.from({ length: n[t.code] }, (_, i) => ({ qid: 'r-' + t.code + i, q: { module: CFA.config.modules(s.tree).find(m => m.topic === t.code).code, topic: t.code, ans: 'A' }, ans: i < right[t.code] ? 'A' : 'B', timeMs: 80000 })));
    const at = Date.now() - 3 * 864e5, base = { kind: 'full', title: 'Full mock', created: at, finished: at, timed: true, items };
    App.data.attempts = [Object.assign({}, base, { id: 'r2', kind: 'retake', finished: at + 1000, items: items.filter(i => i.ans === 'B').map(i => Object.assign({}, i, { ans: 'A' })) }), Object.assign({ id: 'r1' }, base)];
    App.go('dashboard');
  });
  const tile1 = await win.textContent('.tile[data-stat=ready]');
  check('readiness: a full mock gives a range, and retaking its misses does not move it', /64–77%/.test(tile1) && /Close/.test(tile1) && /10 of 10 subjects/.test(tile1), tile1.trim());
  await shot(win, '12e-readiness-tile');
  await win.click('.tile[data-stat=ready]'); await win.waitForSelector('#dlg[open]');
  const why = await win.evaluate(() => ({ rows: document.querySelectorAll('#dlg .brow').length, bar: document.querySelector('#dlg .brow .fill').style.width, text: document.querySelector('#dlg').textContent }));
  check('readiness: the page behind it lists the ten subjects and what was left out', why.rows === 10 && /^\d/.test(why.bar) && /Left out: 53 in retakes/.test(why.text) && /not your chance of passing/.test(why.text), why.rows + ' rows, ' + why.bar);
  await shot(win, '12f-readiness-page');
  await win.click('#dlg button[value=mock]');
  check('readiness: its button goes to the mocks', (await route(win)) === 'mocks');
  await win.evaluate(() => { App.data.attempts = window.__atts; delete window.__atts; App.go('mocks'); });

  // ---------------------------------------------------------------- 8. module tree: rename retags questions
  await win.click('.tabs button[data-route=settings]');
  check('settings: topic weights and module tree start folded', await win.evaluate(() => !document.querySelector('#topicsBox').open && !document.querySelector('#treeBox').open));
  await win.click('#treeBox > summary');
  const inp = win.locator('#treeEd input[data-mf=code][value="1.0.2"]');
  await inp.fill('1.0.2x');
  await win.click('[data-savetree]');
  await dlg(win, 'ok');
  await win.waitForFunction(() => [...document.querySelectorAll('#toast div')].some(d => /Module tree saved/.test(d.textContent)), null, { timeout: 10000 });
  const re = await win.evaluate(() => ({ old: App.data.questions.filter(q => q.module === '1.0.2').length, now: App.data.questions.filter(q => q.module === '1.0.2x').length }));
  check('tree editor: rename retags questions', re.old === 0 && re.now === 4, JSON.stringify(re));

  // ---------------------------------------------------------------- 9. 1.1 features
  check('logo shows next to the title', await win.evaluate(() => { const i = document.querySelector('.top .brand img'); return !!i && i.complete && i.naturalWidth > 0 && i.getBoundingClientRect().width >= 36; }));

  // tag the newest miss on its results page
  const tgt = await win.evaluate(() => { const r = window.CFA.scoring.missLog(App.data.attempts, App.data.stats).find(x => x.ans); return { id: r.attemptId, i: r.idx, qid: r.qid }; });
  await win.evaluate(t => App.go('results', { id: t.id, jump: t.i }), tgt);
  await win.waitForSelector(`#q${tgt.i} button[data-why=calc]`);
  await win.click(`#q${tgt.i} button[data-why=calc]`);
  await win.waitForFunction(i => document.querySelector(`#q${i} button[data-why=calc]`).getAttribute('aria-pressed') === 'true', tgt.i);
  const tg = await win.evaluate(async t => { const a = await window.CFA.db.get('attempts', t.id), s = await window.CFA.db.get('qstats', t.qid); return { why: a.items[t.i].why, counts: s.whyCounts, note: document.querySelector('#tagnote').textContent }; }, tgt);
  check('results: tagging a miss is saved to the attempt and the question', tg.why === 'calc' && tg.counts.calc === 1 && /1 of \d+ tagged/.test(tg.note), JSON.stringify(tg));
  await win.locator(`#q${tgt.i}`).scrollIntoViewIfNeeded(); await shot(win, '13-results-why-tags');

  // mistake log, filtered to Calc, then drill it
  await win.click('.tabs button[data-route=mistakes]');
  await win.waitForSelector('.mlist');
  const open = await win.evaluate(() => ({ ui: document.querySelectorAll('.mlist .mrow').length, want: Math.min(100, window.CFA.scoring.missLog(App.data.attempts, App.data.stats).filter(r => !r.fixed).length) }));
  check('mistake log lists the misses still to fix', open.ui > 0 && open.ui === open.want, JSON.stringify(open));
  await shot(win, '14-mistake-log');
  await win.selectOption('#fwhy', 'calc');
  await win.click('label:has(input[name=fst][value=all])');
  const calcRows = await win.evaluate(() => [...document.querySelectorAll('.mlist .mrow')].map(r => r.querySelector('button[data-why=calc]').getAttribute('aria-pressed')));
  check('mistake log: filter by reason', calcRows.length === 1 && calcRows[0] === 'true', JSON.stringify(calcRows));
  await win.click('label:has(input[name=mcount][value=all])');
  await win.click('[data-drillmiss]');
  await win.waitForSelector('#q0');
  const md = await win.evaluate(() => ({ kind: App.data.session.kind, ids: App.data.session.items.map(i => i.qid) }));
  check('mistake log: "Start the drill" drills exactly the filtered questions', md.kind === 'mistakes' && md.ids.length === 1 && md.ids[0] === tgt.qid, JSON.stringify(md));

  // strike-out in a drill, then tag the miss straight after the reveal
  const key = await win.evaluate(() => App.data.session.items[0].q.ans), others = ['A', 'B', 'C'].filter(L => L !== key);
  await win.click(`#q0 label.opt[data-opt=${others[0]}]`, { button: 'right' });
  await win.keyboard.press('Shift+' + others[1]);
  const st1 = await win.evaluate(() => ({ struck: App.data.session.items[0].struck, cls: [...document.querySelectorAll('#q0 label.opt.struck')].map(l => l.dataset.opt), ans: App.data.session.items[0].ans }));
  check('drill: right-click and Shift+letter strike options out without answering', JSON.stringify(st1.struck) === JSON.stringify(others) && st1.cls.join() === others.join() && !st1.ans, JSON.stringify(st1));
  await shot(win, '15-drill-strike');
  await win.click(`#q0 label.opt[data-opt=${others[0]}] .bub`);
  check('drill: choosing a struck option brings it back', await win.evaluate(o => JSON.stringify(App.data.session.items[0].struck) === JSON.stringify([o]), others[1]));
  await win.click('#q0 button[data-conf=sure]');
  await win.waitForSelector('#q0 button[data-why=concept]');
  await win.click('#q0 button[data-why=concept]');
  check('drill: a miss can be tagged right after the reveal', await win.evaluate(() => App.data.session.items[0].why === 'concept'));
  await win.click('.bar button[data-finish]');
  await win.waitForSelector('.score');
  const tagAfter = await win.evaluate(q => ({ why: App.data.attempts[0].items[0].why, kind: App.data.attempts[0].kind, counts: App.data.stats.get(q).whyCounts }), tgt.qid);
  check('drill: the tag is kept with the attempt and counted on the question', tagAfter.kind === 'mistakes' && tagAfter.why === 'concept' && tagAfter.counts.concept === 1 && tagAfter.counts.calc === 1, JSON.stringify(tagAfter));

  // strike-out in a mock survives moving, the review screen and a restart
  await win.click('.tabs button[data-route=mocks]');
  await pickMock(win, 'QM');
  await win.waitForSelector('#dlg[open]');
  await dlg(win, 'start');
  await win.waitForSelector('.exam-wrap');
  await win.keyboard.press('Shift+A');
  const struckA = () => win.evaluate(() => !!document.querySelector('.xq label.opt[data-opt=A].struck') && App.data.session.items[App.data.session.idx].struck.includes('A'));
  const s1 = await struckA();
  await shot(win, '16-mock-strike');
  await win.keyboard.press('ArrowRight'); await win.keyboard.press('ArrowLeft');
  const s2 = await struckA();
  await win.click('[data-review]'); await win.click('[data-back]');
  const s3 = await struckA();
  // the test can close the app before its last click is on disk (a person gets the "mock is running" question first)
  for (let i = 0; i < 50 && (await win.evaluate(async () => { const x = await window.CFA.db.getKV('session'); return !x || x.stage; })) !== 'run'; i++) await win.waitForTimeout(100);
  await app.close();
  ({ app, win } = await launch()); global.W = () => win;
  await win.click('[data-resume]');
  await win.waitForSelector('.exam-wrap');
  const s4 = await struckA();
  check('mock: strike-out survives moving, the review screen and a restart', s1 && s2 && s3 && s4, JSON.stringify([s1, s2, s3, s4]));
  await win.click('[data-review]'); await win.click('[data-end]');
  await win.waitForSelector('.score');

  await win.click('.tabs button[data-route=dashboard]');
  await win.waitForSelector('.mix');
  const dashWhy = await win.evaluate(() => [...document.querySelectorAll('.sheet')].find(s => /Why I miss/.test(s.textContent)).textContent.replace(/\s+/g, ' '));
  check('dashboard: "Why I miss" shows the tagged mix', /Concept ?1/.test(dashWhy) && /Calc ?1/.test(dashWhy) && /2 of \d+ misses tagged/.test(dashWhy), dashWhy.slice(0, 120));
  await win.locator('.mix').first().scrollIntoViewIfNeeded(); await shot(win, '17-dashboard-why');

  // question pack: share chapter 1.8 from the bank, then open it on Import (all duplicates here)
  const PACK = path.join(BASE, 'pack-1.8.jsonl'); fs.rmSync(PACK, { force: true });
  const stubDialogs = a => a.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, PACK);
  await stubDialogs(app);
  await win.click('.tabs button[data-route=bank]');
  await win.selectOption('#bf select[name=chapter]', '1.8');
  const nShare = await win.evaluate(() => parseInt(document.querySelector('#bcount').textContent, 10));
  await win.click('[data-share]');
  await win.waitForFunction(() => [...document.querySelectorAll('#toast div')].some(d => /Send the file to a friend/.test(d.textContent)), null, { timeout: 10000 });
  const packLines = fs.existsSync(PACK) ? fs.readFileSync(PACK, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [];
  check('pack: shared file has one line per matching question, without notes', nShare > 0 && packLines.length === nShare && packLines.every(o => !('note' in o) && !('flagged' in o)), `${packLines.length} of ${nShare}`);
  await win.click('.tabs button[data-route=import]');
  await win.click('[data-openfile]');
  await win.waitForSelector('#pv .sum');
  const sumDup = await win.textContent('#pv .sum');
  check('pack: opening it again here finds only duplicates', new RegExp(`^0readytosave${nShare}duplicates?`).test(sumDup.replace(/\s+/g, '')), sumDup.replace(/\s+/g, ' '));

  // ---------------------------------------------------------------- 11. 1.2 Formulas
  const clip = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const toastHas = re => win.waitForFunction(r => [...document.querySelectorAll('#toast div')].some(d => new RegExp(r).test(d.textContent)), re.source, { timeout: 8000 }).then(() => true, () => false);
  await win.click('.tabs button[data-route=formulas]');
  await win.waitForSelector('.fx-detail');
  check('formulas: tab opens on PV of an annuity, 772.17', /772\.17/.test(await win.textContent('#fxres')) && /PV of an annuity/.test(await win.textContent('.fx-detail h3')));
  check('formulas: Level I list in curriculum order', /129 of 162/.test(await win.textContent('#fxcnt')) && /Quantitative Methods/.test(await win.textContent('.fx-grp')), await win.textContent('#fxcnt'));
  await win.fill('#fxq', 'bond price');
  await win.click('[data-open="bond-price"]');
  await win.waitForFunction(() => /Bond price/.test(document.querySelector('.fx-detail h3').textContent));
  const px0 = await win.textContent('#fxres');
  await win.fill('#fxins input >> nth=0', '2000');
  const px1 = await win.textContent('#fxres');
  check('formulas: changing an input recomputes', px0 !== px1, `${px0.replace(/\s+/g, ' ')} -> ${px1.replace(/\s+/g, ' ')}`);
  await win.waitForTimeout(600);
  const fxSaved = await win.evaluate(async () => { const v = (await window.CFA.db.getKV('formulaBench')) || {}; return v.vals && v.vals['bond-price']; });
  check('formulas: inputs saved to the database', fxSaved && Object.values(fxSaved).includes('2000'), JSON.stringify(fxSaved));
  await win.click('.fx-tabs [data-t=xl]');
  await win.click('[data-cpb]');
  await win.waitForTimeout(300);
  const blk = await clip();
  check('formulas: Excel block copied with labels, tabs and formulas', /^Bond price\n/.test(blk) && blk.includes('\t2000') && /\t=/.test(blk), blk.split('\n').slice(0, 3).join(' | '));
  await win.click('.fx-tabs [data-t=ba]');
  check('formulas: BA II Plus steps listed', (await win.locator('#fxba li').count()) >= 4);
  await win.locator('.fx-detail h3').click();
  await win.keyboard.press('a');
  check('formulas: A adds to the workbench', await toastHas(/workbench/));
  await win.click('.fx-modes [data-v=bench]');
  const nb = await win.locator('.fx-bchip').count();
  await win.click('[data-copyall]');
  await win.waitForTimeout(300);
  const sheet = await clip();
  check('formulas: workbench copies every block as one sheet', nb >= 1 && sheet.split('\n\n').length === nb, `${nb} chips, ${sheet.split('\n\n').length} blocks`);
  await win.fill('#fxq', '');
  await win.click('.fx-modes [data-v=drill]');
  await win.click('[data-dstart]');
  await win.waitForSelector('#fxans');
  await win.fill('#fxans', '987654321');
  await win.keyboard.press('Enter');
  await win.waitForSelector('.fx-verdict.no');
  await shot(win, '20-formula-drill-miss');
  await win.keyboard.press('Enter');
  await win.waitForSelector('#fxans:not([disabled])');
  const want = await win.evaluate(() => { const D = App.fxDrillState().cur, F = window.CFA.formulas; return String(F.toDisp(D.r[D.o], F.units(D.f)[D.o])); });
  await win.fill('#fxans', want);
  await win.click('[data-dcheck]');
  await win.waitForSelector('.fx-verdict');
  check('formulas: speed drill marks a right answer right', await win.locator('.fx-verdict.ok').count() === 1, want);
  await win.click('[data-dnext]');
  await win.waitForSelector('#fxans:not([disabled])');
  await win.click('[data-dgive]');
  await win.waitForSelector('.fx-verdict.no');
  const fst = await win.evaluate(async () => Object.values((await window.CFA.db.getKV('formulaStats')) || {}));
  const tries = fst.reduce((a, s) => a + s.n, 0), rights = fst.reduce((a, s) => a + s.ok, 0);
  check('formulas: drill results saved, misses due tomorrow', tries === 3 && rights === 1 && fst.filter(s => s.box === 1).length >= 1, `${tries} tries, ${rights} right`);
  await win.click('[data-dend]');
  await win.click('.fx-modes [data-v=recon]');
  check('formulas: reconciler agrees on the example', /All routes agree/.test(await win.textContent('#fxrout')));
  await win.fill('#fxr-cfo', '900');
  check('formulas: reconciler flags a mismatched CFO', /disagree/.test(await win.textContent('#fxrout')) && (await win.locator('.fx-route.bad').count()) > 0);
  await win.fill('#fxr-cfo', '');
  // A question's solution links to its formulas.
  await win.click('.fx-modes [data-v=form]');
  await win.fill('#fxq', 'PV of an annuity');
  await win.click('[data-open="pv-annuity"]');
  await win.click('[data-practise="pv-annuity"]');
  await win.waitForSelector('.bar h2');
  check('formulas: practise questions starts a drill on them', /Formula drill · PV of an annuity/.test(await win.textContent('.bar h2')) && (await win.evaluate(() => App.data.session.items.every(i => i.q.module === '1.0.6' || (i.q.formulas || []).includes('pv-annuity')))));
  await win.click('#q0 label.opt:has(input[value="A"])');
  await win.click('#q0 button[data-conf="sure"]');
  await win.waitForSelector('#q0 .ex .fx-chip[data-fx="pv-annuity"]');
  await win.locator('#q0 .ex .fx-chip').first().scrollIntoViewIfNeeded();
  await shot(win, '21-solution-formula-chips');
  await win.click('#q0 .ex .fx-chip[data-fx="pv-annuity"]');
  await win.waitForSelector('#dlg[open] .fx-pop');
  check('formulas: chip on a solution opens the calculator', /772\.17/.test(await win.textContent('#fxpres')));
  await dlg(win, 'open');
  await win.waitForSelector('.fx-detail');
  check('formulas: popup opens the formula in the tab', (await route(win)) === 'formulas' && /PV of an annuity/.test(await win.textContent('.fx-detail h3')));
  const blocked = await win.evaluate(async () => { document.body.classList.add('exam'); await App.openFormula('pv'); const open = !!document.querySelector('#dlg[open]'); document.body.classList.remove('exam'); return !open; });
  check('formulas: popup stays closed during a mock', blocked);
  await win.click('.tabs button[data-route=mistakes]');
  await win.waitForSelector('.mlist, .empty');
  if (await win.locator('[data-fxdrill]').count()) {
    await win.click('[data-fxdrill]');
    await win.waitForSelector('.fx-drill');
    check('mistakes: speed-drill their formulas opens a drill on them', /Formulas from your mistakes/.test(await win.textContent('.fx-drill')));
  } else check('mistakes: speed-drill their formulas offered', false, 'no button');
  await win.click('.tabs button[data-route=dashboard]');
  check('dashboard: formula speed card', /Formula speed/.test(await win.textContent('#view')) && /formulas drilled/.test(await win.textContent('#view')));
  await win.setViewportSize({ width: 1100, height: 760 });
  const rail = await win.evaluate(() => { const bs = [...document.querySelectorAll('.tabs button')], side = document.querySelector('.top').getBoundingClientRect(); return { n: bs.length, w: Math.round(side.width), inView: bs.every(b => { const r = b.getBoundingClientRect(); return r.width > 30 && r.top >= 0 && r.bottom <= innerHeight; }) }; });
  check('sidebar: folds to icons at 1100 px, all nine sections in view', rail.n === 9 && rail.w <= 80 && rail.inView, JSON.stringify(rail));
  await win.setViewportSize({ width: 1320, height: 860 });
  const full = await win.evaluate(() => { const bs = [...document.querySelectorAll('.tabs button')]; return { w: Math.round(document.querySelector('.top').getBoundingClientRect().width), labels: bs.every(b => b.querySelector('.nl').getBoundingClientRect().width > 20), inView: bs.every(b => b.getBoundingClientRect().bottom <= innerHeight), cur: document.querySelector('.tabs [aria-current=page]').dataset.route }; });
  check('sidebar: names shown at 1320 px, all in view, current screen marked', full.w >= 200 && full.labels && full.inView && full.cur === 'dashboard', JSON.stringify(full));

  // ---------------------------------------------------------------- single instance
  const second = spawn(EXE, (APPDIR ? [APPDIR] : []).concat(['--no-sandbox']), { env, stdio: 'ignore' });
  const code = await new Promise(res => { const t = setTimeout(() => { second.kill(); res('still running'); }, 8000); second.on('exit', c => { clearTimeout(t); res(c); }); });
  check('single instance: second launch exits', code === 0, 'exit ' + code);

  const errs = win.errors.filter(e => !/Content Security Policy/.test(e));
  check('no console errors', errs.length === 0, errs.join(' | '));
  await app.close();

  // ---------------------------------------------------------------- 10. the pack in a fresh data folder (a friend's PC)
  const DATA2 = BASE + '/data-friend'; fs.rmSync(DATA2, { recursive: true, force: true });
  ({ app, win } = await launch({ CFA_L1_MOCK_DATA_DIR: DATA2 })); global.W = () => win;
  await stubDialogs(app);
  await win.click('.tabs button[data-route=import]');
  await win.click('[data-openfile]');
  await win.waitForSelector('#pv .sum');
  const sampleDups = packLines.filter(o => o.source === 'sample').length, wantReady = packLines.length - sampleDups;
  const sumFresh = (await win.textContent('#pv .sum')).replace(/\s+/g, '');
  check('pack: a fresh app gets every question that is new to it', sumFresh.startsWith(`${wantReady}readytosave`) && (!sampleDups || sumFresh.includes(`${sampleDups}duplicate`)), sumFresh);
  await win.click('[data-save]');
  await win.waitForSelector('[data-drillnew]');
  check('pack: saved into the fresh bank', (await win.evaluate(() => App.data.questions.length)) === 12 + wantReady);
  // questions for a topic that is switched off: its modules are built in, and saving switches it on
  const pmRow = () => win.evaluate(() => { App.go('dashboard'); return document.querySelector('[data-subj="heat:PM"] .sn small').textContent; });
  const rowBefore = await pmRow();
  await win.click('.tabs button[data-route=import]');
  await win.fill('#paste', ['PM-1.1', 'PM-1.2', 'PM-1.2'].map((m, i) => JSON.stringify({ topic: 'PM', module: m, q: `New topic question ${i}?`, formulas: i ? ['capm'] : [], A: 'one', B: 'two', C: 'three', ans: 'A', why: 'because' })).join('\n'));
  await win.click('[data-preview]');
  await win.waitForSelector('#pv .sum');
  const pre = await win.textContent('#pv');
  check('import: questions for another topic are ready at once, and it says the topic will be switched on', /3 ready to save/.test(pre) && !/unknown/i.test(pre) && /switches on Portfolio Management/.test(pre));
  await shot(win, '27-import-other-topic', true);
  await win.click('[data-save]');
  await win.waitForSelector('[data-drillnew]');
  const pm = await win.evaluate(() => ({ n: App.data.questions.filter(q => q.topic === 'PM').length, on: App.settings().topics.filter(t => t.active).map(t => t.code).join() }));
  check('import: questions saved and only their topic switched on', pm.n === 3 && pm.on === 'QM,PM', JSON.stringify(pm));
  // each solution shows its own question's formulas, in a drill and for attempts saved without the list
  await win.click('[data-drillnew]');
  await dlg(win, 'start');   // 10 asked for, 3 there
  await win.waitForSelector('#q0 label.opt');
  const items = await win.evaluate(() => App.data.session.items.map(i => i.q.q)), chips = {};
  for (let i = 0; i < items.length; i++) {
    await win.click(`#q${i} label.opt:has(input[value="A"])`);
    await win.click(`#q${i} button[data-conf="sure"]`);
    await win.waitForSelector(`#q${i} .ex`);
    chips[items[i]] = await win.evaluate(k => [...document.querySelectorAll(`#q${k} .ex .fx-chip`)].map(b => b.dataset.fx).join(), i);
  }
  check('drill: formula buttons are the question\'s own', items.length === 3 && chips['New topic question 0?'] === '' && chips['New topic question 1?'] === 'capm' && chips['New topic question 2?'] === 'capm', JSON.stringify(chips));
  const old = await win.evaluate(() => { const q = Object.assign({}, App.data.questions.find(x => x.q === 'New topic question 1?')); delete q.formulas; return App.formulaChips(q); });
  check('older attempts: formula buttons come from the bank', /data-fx="capm"/.test(old));
  await win.evaluate(() => App.clearSession());
  const rowAfter = await pmRow();
  check('home: a subject says it has no questions, then counts them', rowBefore === 'No questions yet' && rowAfter === '3 questions, not started', `${rowBefore} → ${rowAfter}`);
  const menu = await win.evaluate(() => { App.go('bank'); return [...document.querySelector('#bf select[name=chapter]').children].slice(1).map(o => o.label || o.textContent).join('|'); });
  check('bank: the filter lists the ten subjects', menu === TEN, menu);
  await win.selectOption('#bf select[name=chapter]', 'topic:PM');
  check('bank: filtering by subject', /^3 matches/.test(await win.textContent('#bcount')), await win.textContent('#bcount'));
  await shot(win, '28-home-two-topics', true);
  // a module that isn't in any list: create it from the preview
  await win.click('.tabs button[data-route=import]');
  await win.fill('#paste', JSON.stringify({ topic: 'Equities', module: 'Market Organization and Structure', q: 'Old equity question?', A: 'one', B: 'two', C: 'three', ans: 'A', why: 'because' }));
  await win.click('[data-preview]');
  await win.waitForSelector('[data-applyremap]');
  const mk = { btn: await win.textContent('[data-applyremap]'), to: await win.inputValue('[data-remap="0"]'), name: await win.inputValue('[data-newname="0"]'), where: /Will be EQ-1\.13/.test(await win.textContent('#pv')) };
  check('import: an unknown module can be created in its topic', mk.btn === 'Create this module' && mk.to === '__new__' && mk.name === 'Market Organization and Structure' && mk.where, JSON.stringify(mk));
  await shot(win, '29-import-create-module', true);
  await win.click('[data-applyremap]');
  await win.waitForFunction(() => /1 ready to save/.test(document.querySelector('#pv .sum').textContent));
  await win.click('[data-save]');
  await win.waitForSelector('[data-drillnew]');
  check('import: the new module is saved in its topic', await win.evaluate(() => App.data.questions.some(q => q.module === 'EQ-1.13' && q.topic === 'EQ') && App.settings().topics.find(t => t.code === 'EQ').active));
  // a mock for a subject other than Quant, from the list to the results
  await win.evaluate(() => App.go('mocks'));
  const mk1 = await win.evaluate(() => { const rows = [...document.querySelectorAll('#mockForm .sj')]; return { names: rows.map(r => r.querySelector('b').textContent).join('|'), open: rows.filter(r => !r.querySelector('input').disabled).map(r => r.dataset.topic).join(), get: rows.filter(r => r.querySelector('[data-fill]')).length }; });
  check('subject mocks: all ten subjects listed; those without questions offer to get some', mk1.names === TEN && mk1.open.split(',').includes('PM') && mk1.open.split(',').length + mk1.get === 10, JSON.stringify(mk1));
  await win.click('#mockForm label:has(input[value=PM])');
  const n1 = await win.textContent('#mockNote'); await win.click('#mockForm label:has(input[name=len][value=long])'); const n2 = await win.textContent('#mockNote');
  check('subject mocks: says how many questions are ready for each length', /^3 of 22 questions ready.*3 questions in 4:30/.test(n1) && /^3 of 45/.test(n2), n1 + ' / ' + n2);
  await win.click('#mockForm label:has(input[name=len][value=short])'); await win.click('#mockForm [data-begin]'); await win.waitForSelector('#dlg[open]');
  const d1 = await win.textContent('#dlg');
  check('subject mocks: the start screen names the subject, the shortfall and the empty modules', /Portfolio Management mock: ready/.test(d1) && /Short by 19 questions/.test(d1) && /4 of these 6 modules have no questions yet/.test(d1));
  await shot(win, '30-subject-mock-start');
  await dlg(win, 'start'); await win.waitForSelector('.exam-wrap');
  await win.keyboard.press('a'); await win.click('[data-review]'); await win.waitForSelector('.review'); await win.click('[data-end]');
  if (await win.locator('#dlg[open]').count()) await win.click('#dlg .df button.solid, #dlg .df button.danger');
  await win.waitForFunction(() => App.route === 'results');
  const a1 = await win.evaluate(() => { const a = App.data.attempts[0]; return { kind: a.kind, topic: a.config.topic, title: a.title, only: a.items.every(i => i.q.topic === 'PM'), n: a.items.length, limit: a.timeLimitMs }; });
  check('subject mocks: only that subject, at 90 seconds a question, saved under its name', a1.kind === 'subject' && a1.topic === 'PM' && a1.title === 'Portfolio Management mock' && a1.only && a1.n === 3 && a1.limit === 270000, JSON.stringify(a1));
  await win.evaluate(() => App.go('mocks'));
  const back = await win.evaluate(() => ({ on: document.querySelector('#mockForm input[name=topic]:checked').value, row: document.querySelector('#mockForm [data-topic=PM] .sje').textContent.trim().replace(/\s+/g, ' ') }));
  check('subject mocks: the last mock is remembered with its score', back.on === 'PM' && /^last mock\d+%$/.test(back.row.replace('last mock ', 'last mock')), JSON.stringify(back));
  await win.click('[data-savesub]'); await dlg(win, 'ok'); await win.waitForSelector('[data-runcfg]');
  await win.click('[data-runcfg]'); await win.waitForSelector('#dlg[open]');
  check('subject mocks: a saved setup starts the same subject', /Portfolio Management mock: ready/.test(await win.textContent('#dlg')));
  await dlg(win, 'cancel');
  await win.evaluate(() => App.go('dashboard'));
  check('home: the last mock is named by its subject', /Portfolio Management mock/.test(await win.textContent('.tiles [data-stat=mock]')));
  // settings saved by an older version (Quant only, no version mark): every topic's modules arrive, nothing else moves
  await win.evaluate(async () => {
    const s = JSON.parse(JSON.stringify(App.settings())); delete s.treeVersion;
    s.tree = s.tree.filter(c => c.topic === 'QM'); s.tree[0].name = 'My own name'; s.dailyGoal = 17; s.topics.forEach(t => { t.active = t.code === 'QM'; });
    await CFA.db.setKV('settings', s);
  });
  await win.reload();
  await win.waitForFunction(() => window.__cfaReady === true);
  const up = await win.evaluate(() => { const s = App.settings(); return { chapters: s.tree.filter(c => c.topic !== 'QM').map(c => c.code + ':' + c.modules.length).join(), first: s.tree[0].name, goal: s.dailyGoal, on: s.topics.filter(t => t.active).map(t => t.code).join(), qs: App.data.questions.length }; });
  check('upgrade: every topic has its modules; names, settings and questions are kept', up.chapters === 'ECO-1:8,FSA-1:12,CF-1:7,EQ-1:12,FI-1:19,DER-1:10,ALT-1:7,PM-1:6,ETH-1:10' && up.first === 'My own name' && up.goal === 17 && up.on === 'QM' && up.qs === 12 + wantReady + 4, JSON.stringify(up));
  const errs2 = win.errors.filter(e => !/Content Security Policy/.test(e));
  check('fresh app: no console errors', errs2.length === 0, errs2.join(' | '));
  await app.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  fs.writeFileSync(BASE + '/results.json', JSON.stringify(results, null, 1));
  process.exit(failed.length ? 1 : 0);
})().catch(async e => { console.error('CRASH', String(e).split('\n')[0]); try { await global.W().screenshot({ path: SHOTS + '/crash.png' }); console.log('dialog:', await global.W().evaluate(() => document.querySelector('#dlg[open]') ? document.querySelector('#dlg').textContent : 'none')); } catch (x) {} process.exit(2); });
