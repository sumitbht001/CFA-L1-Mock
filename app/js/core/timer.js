/* Countdown with pace, warnings and auto-submit. The clock and scheduler are injectable so tests can drive time. */
(function (root, name, deps, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory.apply(null, deps.map(function (d) { return require('./' + d + '.js'); }));
  else { root.CFA = root.CFA || {}; root.CFA[name] = factory.apply(null, deps.map(function (d) { return root.CFA[d]; })); }
})(this, 'timer', ['util'], function (util) {
  'use strict';

  /** How far ahead or behind exam pace the candidate is. */
  function pace(totalMs, remainingMs, answered, n) {
    const elapsed = Math.max(0, totalMs - remainingMs), per = n ? totalMs / n : Infinity;
    const expected = Math.min(n, Math.floor(elapsed / per)), diff = answered - expected;
    const text = diff < 0 ? `${-diff} question${diff === -1 ? '' : 's'} behind pace` : diff > 0 ? `${diff} ahead of pace` : 'On pace';
    return { elapsed, expected, diff, text };
  }

  /**
   * createCountdown({totalMs, remainingMs, now, every, onTick, onWarn, onExpire, warnAt})
   * every(fn) -> stop function (defaults to a 250 ms interval). Warnings fire once per threshold (minutes)
   * that is crossed while running; onExpire fires exactly once when time reaches zero.
   */
  function createCountdown(o) {
    const now = o.now || (() => Date.now());
    const every = o.every || (fn => { const h = setInterval(fn, 250); return () => clearInterval(h); });
    const warnAt = (o.warnAt || [30, 10, 5]).slice().sort((a, b) => b - a);
    let rem = o.remainingMs != null ? o.remainingMs : o.totalMs, endAt = 0, running = false, stopLoop = null, expired = rem <= 0;
    const warned = new Set(warnAt.filter(m => rem <= m * 60000));
    function tick() {
      if (!running) return rem;
      rem = Math.max(0, endAt - now());
      for (const m of warnAt) if (!warned.has(m) && rem <= m * 60000) { warned.add(m); if (rem > 0 && o.onWarn) o.onWarn(m); }
      if (o.onTick) o.onTick(rem);
      if (rem <= 0 && !expired) { expired = true; halt(); if (o.onExpire) o.onExpire(); }
      return rem;
    }
    function halt() { running = false; if (stopLoop) { stopLoop(); stopLoop = null; } }
    return {
      start() { if (running || expired) return; running = true; endAt = now() + rem; stopLoop = every(tick); tick(); },
      pause() { if (!running) return; rem = Math.max(0, endAt - now()); halt(); },
      tick,
      remaining() { return running ? Math.max(0, endAt - now()) : rem; },
      isRunning() { return running; },
      isExpired() { return expired; },
      stop() { if (running) rem = Math.max(0, endAt - now()); halt(); }
    };
  }
  return { pace, createCountdown };
});
