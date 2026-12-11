/* CFA L1 Mock: Electron main process.
   Fully offline: pages come from the app:// protocol with a strict CSP, every http(s)/ws request is cancelled,
   new windows and outside navigation are refused. Data lives in IndexedDB under userData (%APPDATA%\CFA L1 Mock),
   which the uninstaller leaves alone; JSON backups go to Documents\CFA L1 Mock\backups. */
'use strict';
const { app, BrowserWindow, protocol, session, ipcMain, dialog, shell, clipboard, nativeTheme, Notification, screen, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_ID = 'com.cfal1mock.app';
const NAME = 'CFA L1 Mock';
const ROOT = path.join(__dirname, '..', 'app');
const ICON = path.join(ROOT, 'img', 'icon.png');
const KEEP_BACKUPS = 30;
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };

// Optional data folder override (used by the automated click-through; never needed in normal use).
if (process.env.CFA_L1_MOCK_DATA_DIR) app.setPath('userData', path.resolve(process.env.CFA_L1_MOCK_DATA_DIR));
const backupDir = () => process.env.CFA_L1_MOCK_DATA_DIR ? path.join(app.getPath('userData'), 'backups') : path.join(app.getPath('documents'), NAME, 'backups');
const statePath = name => path.join(app.getPath('userData'), name);

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let win = null, mockRunning = false, dueCount = null, pendingNotify = null, quitting = false;

// ---------------------------------------------------------------- small json state files
function readJSON(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; } }
function writeJSON(file, value) {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(value)); fs.renameSync(tmp, file); } catch (e) { console.error('state write failed', e); }
}
let mainState = { reminder: { on: false, time: '19:00' }, lastNotified: '' };

// ---------------------------------------------------------------- single instance
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.setAppUserModelId(APP_ID);
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { quitting = true; });
}

function start() {
  mainState = Object.assign(mainState, readJSON(statePath('main-state.json'), {}));
  Menu.setApplicationMenu(null);

  // Serve the app from inside the package only, with the CSP as a real header.
  protocol.handle('app', async req => {
    let u; try { u = new URL(req.url); } catch (e) { return new Response('Bad request', { status: 400 }); }
    if (u.host !== 'cfa') return new Response('Not found', { status: 404 });
    let rel = decodeURIComponent(u.pathname || '/'); if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT + path.sep)) return new Response('Forbidden', { status: 403 });
    try {
      const data = await fs.promises.readFile(file);
      return new Response(data, { headers: { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
    } catch (e) { return new Response('Not found', { status: 404 }); }
  });

  // No network, ever.
  const ses = session.defaultSession;
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'ftp://*/*'] }, (_d, cb) => cb({ cancel: true }));
  // Chromium would otherwise download spell-check dictionaries from Google; the app has no use for them.
  ses.setSpellCheckerEnabled(false);
  ses.setSpellCheckerLanguages([]);
  ses.setSpellCheckerDictionaryDownloadURL('https://localhost.invalid/');
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);

  nativeTheme.themeSource = 'system';
  createWindow();
  setInterval(checkReminder, 30 * 1000);
}

app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (ev, url) => { if (!url.startsWith('app://cfa/')) ev.preventDefault(); });
  wc.on('will-redirect', (ev, url) => { if (!url.startsWith('app://cfa/')) ev.preventDefault(); });
  wc.on('will-attach-webview', ev => ev.preventDefault());
});

// ---------------------------------------------------------------- window
function windowState() {
  const s = readJSON(statePath('window-state.json'), null), def = { width: 1320, height: 860 };
  if (!s || !s.width || !s.height) return def;
  const out = { width: Math.max(1100, s.width), height: Math.max(700, s.height), maximized: !!s.maximized, fullscreen: false };
  if (Number.isFinite(s.x) && Number.isFinite(s.y)) {
    const visible = screen.getAllDisplays().some(d => { const a = d.workArea; return s.x < a.x + a.width - 80 && s.x + out.width > a.x + 80 && s.y >= a.y - 10 && s.y < a.y + a.height - 80; });
    if (visible) { out.x = s.x; out.y = s.y; }
  }
  return out;
}
function saveWindowState() {
  if (!win || win.isDestroyed()) return;
  const b = win.isMaximized() || win.isFullScreen() || win.isMinimized() ? (win.__normal || win.getNormalBounds()) : win.getBounds();
  writeJSON(statePath('window-state.json'), { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() });
}

function createWindow() {
  const st = windowState(), hidden = process.argv.includes('--hidden');
  win = new BrowserWindow({
    width: st.width, height: st.height, x: st.x, y: st.y, minWidth: 1100, minHeight: 700, show: false, title: NAME,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141312' : '#ffffff', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false, devTools: !app.isPackaged }
  });
  if (st.maximized) win.maximize();
  win.once('ready-to-show', () => { if (hidden) win.minimize(); else win.show(); });

  let t = null;
  const remember = () => { if (!win.isMaximized() && !win.isFullScreen() && !win.isMinimized()) win.__normal = win.getBounds(); clearTimeout(t); t = setTimeout(saveWindowState, 400); };
  win.on('resize', remember); win.on('move', remember); win.on('maximize', remember); win.on('unmaximize', remember);
  win.on('enter-full-screen', () => win.webContents.send('fullscreen-changed', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen-changed', false));

  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); return; }
    if (input.key === 'Escape' && mockRunning) { e.preventDefault(); return; }
    const k = String(input.key).toLowerCase();
    if (app.isPackaged && (input.key === 'F5' || input.key === 'F12' || ((input.control || input.meta) && (k === 'r' || (input.shift && k === 'i'))))) e.preventDefault();
  });

  win.on('close', e => {
    saveWindowState();
    if (mockRunning && !process.env.CFA_TEST_NO_CONFIRM) {
      const r = dialog.showMessageBoxSync(win, { type: 'warning', title: NAME, buttons: ['Keep going', 'Close anyway'], defaultId: 0, cancelId: 0, noLink: true,
        message: 'A mock is running.', detail: 'Your answers so far are saved. If you close now, the mock pauses and you can resume it from the dashboard next time.' });
      if (r === 0) { e.preventDefault(); quitting = false; }
    }
  });
  win.on('closed', () => { win = null; });

  win.loadURL('app://cfa/index.html');
}

// ---------------------------------------------------------------- backups
const BACKUP_RE = /^cfa-l1-mock-backup-[\w.-]+\.json$/;
function stamp(d) { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; }
async function listBackups() {
  const dir = backupDir();
  let names = []; try { names = (await fs.promises.readdir(dir)).filter(n => BACKUP_RE.test(n)); } catch (e) { return []; }
  const out = [];
  for (const n of names) { try { const s = await fs.promises.stat(path.join(dir, n)); out.push({ name: n, size: s.size, mtime: s.mtimeMs }); } catch (e) { /* gone */ } }
  return out.sort((a, b) => (a.name < b.name ? 1 : -1));
}
async function prune() {
  const list = await listBackups();
  for (const b of list.slice(KEEP_BACKUPS)) { try { await fs.promises.unlink(path.join(backupDir(), b.name)); } catch (e) { /* ignore */ } }
}
function validJSONText(text) { if (typeof text !== 'string' || text.length > 300 * 1024 * 1024) return false; try { JSON.parse(text); return true; } catch (e) { return false; } }

ipcMain.handle('backup:write', async (_e, json, reason) => {
  try {
    if (!validJSONText(json)) return { ok: false, error: 'Backup data was not valid JSON' };
    const dir = backupDir(); await fs.promises.mkdir(dir, { recursive: true });
    const tag = String(reason || 'manual').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'manual';
    let name = `cfa-l1-mock-backup-${stamp(new Date())}-${tag}.json`, n = 2;
    while (fs.existsSync(path.join(dir, name))) name = `cfa-l1-mock-backup-${stamp(new Date())}-${tag}-${n++}.json`;
    const file = path.join(dir, name), tmp = file + '.tmp';
    await fs.promises.writeFile(tmp, json, 'utf8'); await fs.promises.rename(tmp, file);
    await prune();
    return { ok: true, name, path: file };
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('backup:list', () => listBackups());
ipcMain.handle('backup:read', async (_e, name) => {
  if (typeof name !== 'string' || !BACKUP_RE.test(name) || name.includes('/') || name.includes('\\')) return { ok: false, error: 'Not a backup file name' };
  try { return { ok: true, name, text: await fs.promises.readFile(path.join(backupDir(), name), 'utf8') }; } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('backup:export', async (_e, json) => {
  if (!validJSONText(json)) return { ok: false, error: 'Export data was not valid JSON' };
  const dir = path.dirname(backupDir()); try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* ignore */ }
  const r = await dialog.showSaveDialog(win, { title: 'Export CFA L1 Mock data', defaultPath: path.join(dir, `cfa-l1-mock-export-${stamp(new Date())}.json`), filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  try { await fs.promises.writeFile(r.filePath, json, 'utf8'); return { ok: true, path: r.filePath }; } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('backup:open', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Restore CFA L1 Mock data', defaultPath: backupDir(), properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  try {
    const st = await fs.promises.stat(r.filePaths[0]); if (st.size > 300 * 1024 * 1024) return { ok: false, error: 'That file is too large to be a backup' };
    return { ok: true, name: path.basename(r.filePaths[0]), text: await fs.promises.readFile(r.filePaths[0], 'utf8') };
  } catch (e) { return { ok: false, error: e.message }; }
});
// Question packs: plain text files (JSON Lines) the user saves or opens through a native dialog.
ipcMain.handle('file:saveText', async (_e, text, suggested) => {
  if (typeof text !== 'string' || !text.length || text.length > 50 * 1024 * 1024) return { ok: false, error: 'Nothing to save' };
  const dir = path.dirname(backupDir()); try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* ignore */ }
  const name = String(suggested || 'questions.jsonl').replace(/[^\w .-]/g, '_').slice(0, 120);
  const r = await dialog.showSaveDialog(win, { title: 'Save a question pack', defaultPath: path.join(dir, name), filters: [{ name: 'Question pack (JSON Lines)', extensions: ['jsonl'] }, { name: 'Text', extensions: ['txt'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  try { await fs.promises.writeFile(r.filePath, text, 'utf8'); return { ok: true, path: r.filePath }; } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('file:openText', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Open a question pack', defaultPath: path.dirname(backupDir()), properties: ['openFile'], filters: [{ name: 'Question pack or text', extensions: ['jsonl', 'json', 'txt', 'md'] }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  try {
    const st = await fs.promises.stat(r.filePaths[0]); if (st.size > 20 * 1024 * 1024) return { ok: false, error: 'That file is larger than 20 MB' };
    return { ok: true, name: path.basename(r.filePaths[0]), text: await fs.promises.readFile(r.filePaths[0], 'utf8') };
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('backup:folder', async () => { await fs.promises.mkdir(backupDir(), { recursive: true }); return shell.openPath(backupDir()); });
ipcMain.handle('backup:dir', () => backupDir());

// ---------------------------------------------------------------- misc renderer services
ipcMain.handle('app:info', () => ({
  version: app.getVersion(), isPackaged: app.isPackaged, userData: app.getPath('userData'), backupDir: backupDir(), platform: process.platform,
  portable: !!process.env.PORTABLE_EXECUTABLE_DIR, timeScale: Math.max(1, Number(process.env.CFA_TIME_SCALE) || 1)
}));
ipcMain.handle('clipboard:write', (_e, text) => { clipboard.writeText(String(text)); return true; });
ipcMain.on('mock:running', (_e, on) => { mockRunning = !!on; });
ipcMain.on('win:fullscreen-toggle', () => { if (win) win.setFullScreen(!win.isFullScreen()); });
ipcMain.on('win:fullscreen', (_e, on) => { if (win && win.isFullScreen() !== !!on) win.setFullScreen(!!on); });
ipcMain.handle('win:is-fullscreen', () => !!(win && win.isFullScreen()));
ipcMain.on('theme', (_e, t) => {
  nativeTheme.themeSource = t === 'light' || t === 'dark' ? t : 'system';
  if (win) win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#141312' : '#ffffff');
});
ipcMain.handle('login:set', (_e, on) => {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return { ok: false, on: false, error: 'Opening at sign-in is only available on Windows' };
  try {
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    app.setLoginItemSettings({ openAtLogin: !!on, path: exe, args: ['--hidden'] });
    return { ok: true, on: !!on };
  } catch (e) { return { ok: false, on: false, error: e.message }; }
});

// ---------------------------------------------------------------- daily reminder
ipcMain.on('reminder:set', (_e, r) => {
  const time = /^\d{2}:\d{2}$/.test(r && r.time) ? r.time : '19:00';
  mainState.reminder = { on: !!(r && r.on), time };
  writeJSON(statePath('main-state.json'), mainState);
});
ipcMain.on('due:count', (_e, n) => {
  dueCount = Math.max(0, Math.floor(Number(n) || 0));
  if (pendingNotify) { clearTimeout(pendingNotify); pendingNotify = null; notify(); }
});
function today() { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function checkReminder() {
  const r = mainState.reminder; if (!r || !r.on || !win || pendingNotify) return;
  const [h, m] = r.time.split(':').map(Number), now = new Date();
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m || mainState.lastNotified === today()) return;
  mainState.lastNotified = today(); writeJSON(statePath('main-state.json'), mainState);
  // Ask the page for a fresh count (it answers through due:count); fall back to the last known count.
  win.webContents.send('navigate', '__refresh');
  pendingNotify = setTimeout(() => { pendingNotify = null; notify(); }, 3000);
}
function notify() {
  if (!Notification.isSupported()) return;
  const n = dueCount || 0;
  const note = new Notification({ title: NAME, body: n ? `${n} question${n === 1 ? '' : 's'} due for review today` : 'No questions due for review today. A 10-question drill keeps your streak going.', icon: ICON, silent: false });
  note.on('click', () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send('navigate', n ? 'review' : 'drill'); });
  note.show();
}
