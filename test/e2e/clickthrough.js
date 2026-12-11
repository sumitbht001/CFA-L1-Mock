// Click-through of the app: drill, import with a broken line, a Quant mock that times out, backup and restore,
// dashboard, resume after reopening, full-mock break, module rename, single instance.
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

async function launch() {
  const args = (APPDIR ? [APPDIR] : []).concat(['--no-sandbox']);
  const app = await _electron.launch({ executablePath: EXE, args, env });
  const win = await app.firstWindow();
  win.errors = [];
  win.on('console', m => { if (m.type() === 'error') win.errors.push(m.text()); });
  win.on('pageerror', e => win.errors.push('pageerror: ' + e.message));
  await win.waitForFunction(() => window.__cfaReady === true, null, { timeout: 20000 });
  return { app, win };
}
const shot = (win, name, full) => win.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: !!full });
const route = win => win.evaluate(() => App.route);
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
  await win.click('[data-mock=quant]');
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
  const dash = await win.evaluate(() => ({ streak: document.querySelectorAll('.strip > div')[2].textContent.replace(/\s+/g, ' '), today: document.querySelectorAll('.strip > div')[3].textContent.replace(/\s+/g, ' '), ready: document.querySelectorAll('.strip > div')[4].textContent.replace(/\s+/g, ' '), cells: document.querySelectorAll('.hc[data-drill]').length, scored: [...document.querySelectorAll('.hc[data-drill]')].filter(c => /%/.test(c.textContent)).length, due: document.querySelectorAll('.strip > div')[1].textContent.replace(/\s+/g, ' ') }));
  check('dashboard: heatmap, streak, today, due and readiness render', dash.cells === 41 && dash.scored > 0 && /1 day/.test(dash.streak), JSON.stringify(dash));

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

  // ---------------------------------------------------------------- 8. module tree: rename retags questions
  await win.click('.tabs button[data-route=settings]');
  const inp = win.locator('#treeEd input[data-mf=code][value="1.0.2"]');
  await inp.fill('1.0.2x');
  await win.click('[data-savetree]');
  await dlg(win, 'ok');
  await win.waitForFunction(() => [...document.querySelectorAll('#toast div')].some(d => /Module tree saved/.test(d.textContent)), null, { timeout: 10000 });
  const re = await win.evaluate(() => ({ old: App.data.questions.filter(q => q.module === '1.0.2').length, now: App.data.questions.filter(q => q.module === '1.0.2x').length }));
  check('tree editor: rename retags questions', re.old === 0 && re.now === 4, JSON.stringify(re));

  // ---------------------------------------------------------------- single instance
  const second = spawn(EXE, (APPDIR ? [APPDIR] : []).concat(['--no-sandbox']), { env, stdio: 'ignore' });
  const code = await new Promise(res => { const t = setTimeout(() => { second.kill(); res('still running'); }, 8000); second.on('exit', c => { clearTimeout(t); res(c); }); });
  check('single instance: second launch exits', code === 0, 'exit ' + code);

  const errs = win.errors.filter(e => !/Content Security Policy/.test(e));
  check('no console errors', errs.length === 0, errs.join(' | '));
  await app.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  fs.writeFileSync(BASE + '/results.json', JSON.stringify(results, null, 1));
  process.exit(failed.length ? 1 : 0);
})().catch(async e => { console.error('CRASH', String(e).split('\n')[0]); try { await global.W().screenshot({ path: SHOTS + '/crash.png' }); console.log('dialog:', await global.W().evaluate(() => document.querySelector('#dlg[open]') ? document.querySelector('#dlg').textContent : 'none')); } catch (x) {} process.exit(2); });
