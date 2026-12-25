/* Runs before the first paint: puts back the colours of last time, so the window does not flash in another colour while the
   settings load. The settings stay the truth; App.applyTheme corrects this right after. */
(function () {
  'use strict';
  try {
    const l = JSON.parse(localStorage.getItem('look') || '{}'), root = document.documentElement;
    if (l.theme === 'light' || l.theme === 'dark') root.dataset.theme = l.theme;
    if (l.accent === 'blue') root.dataset.accent = l.accent;
  } catch (e) { /* the defaults are fine */ }
})();
