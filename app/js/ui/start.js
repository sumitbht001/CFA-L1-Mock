/* Startup: read app info, open the database, apply the theme, show the dashboard, schedule the daily backup. */
(async function () {
  'use strict';
  const App = window.App, api = App.api;
  try { if (api) Object.assign(App.info, await api.info()); } catch (e) { console.error(e); }
  try { await App.load(); }
  catch (e) {
    document.querySelector('#view').innerHTML = `<div class="sheet"><h3>Your data could not be opened</h3><p class="mute">${App.esc(e && e.message || e)}</p><p>Close every CFA L1 Mock window and start it again. Backups are in Documents\\CFA L1 Mock\\backups.</p></div>`;
    return;
  }
  App.applyTheme(App.settings().theme);
  document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('button[data-route]'); if (b) App.go(b.dataset.route); });
  App.refreshBadges();
  App.go('dashboard');
  App.syncReminder();
  App.dailyBackup();
  setInterval(() => { App.dailyBackup(); App.refreshBadges(); }, 60 * 60 * 1000);
  if (api) api.onNavigate(route => {
    if (route === '__refresh') return App.refreshBadges();
    if (!document.body.classList.contains('exam') && App.views[route]) App.go(route);
  });
  window.__cfaReady = true;
})();
