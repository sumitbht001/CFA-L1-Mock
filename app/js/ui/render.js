/* Shared rendering: question cards in the booklet style, per-question tools, bar rows and inline SVG charts. */
(function () {
  'use strict';
  const { util, prompt, config } = window.CFA;
  const App = window.App, esc = util.esc, L3 = ['A', 'B', 'C'];
  const R = App.R = {};
  const CONF = { sure: 'Sure', unsure: 'Unsure', guess: 'Guess' };
  R.CONF = CONF;

  R.exHTML = function (q, ans, conf) {
    const ok = ans === q.ans;
    const wrong = L3.filter(L => L !== q.ans && q.wrong && q.wrong[L]).map(L => `<p><b>Why not ${L}:</b> ${esc(q.wrong[L])}</p>`).join('');
    const keys = q.keys ? `<div class="keys"><span class="lbl">BA II Plus</span>${q.keys.split(/\s*→\s*/).filter(Boolean).map(k => `<kbd>${esc(k)}</kbd>`).join('<span class="ar">→</span>')}</div>` : '';
    const fxl = App.formulaChips ? App.formulaChips(q) : '';
    return `<p class="verdict ${ok ? 'ok' : 'no'}">${ok ? 'Correct.' : (ans ? 'Not quite.' : 'Left blank.') + ' The answer is ' + q.ans + '.'}${conf ? ` <span class="chip">${esc(CONF[conf])}</span>` : ''}</p><p>${esc(q.why)}</p>${keys}${fxl}${wrong}`;
  };

  /** Copy for Claude, my note, flag and report-wrong-key for a question still in the bank. */
  R.toolsHTML = function (it, idx) {
    const bq = App.qById(it.qid);
    const copy = `<button type="button" data-act="claude" data-i="${idx}">Copy for Claude</button>`;
    if (!bq) return `<div class="tools">${copy}<span class="small mute">This question is no longer in your bank.</span></div>`;
    return `<div class="tools">${copy}<button type="button" data-act="note" data-i="${idx}">${bq.note ? 'Edit my note' : 'Add a note'}</button><button type="button" data-act="flag" data-i="${idx}" aria-pressed="${bq.flagged}">${bq.flagged ? 'Flagged' : 'Flag'}</button><button type="button" data-act="report" data-i="${idx}" aria-pressed="${bq.reported}">${bq.reported ? 'Reported: out of mocks (clear)' : 'Report wrong key'}</button></div>
      <div class="mynote" id="note${idx}">${bq.note ? `<p><span class="lbl">My note</span>${esc(bq.note)}</p>` : ''}</div>`;
  };

  /** "Why did I miss it?" tag buttons for a missed (wrong or blank) item. */
  R.whyHTML = function (it, idx) {
    if (it.ans === it.q.ans) return '';
    return `<div class="why"><span class="lbl">Why did I miss it?</span>${config.WHY.map(w => `<button type="button" data-why="${w.code}" data-i="${idx}" aria-pressed="${it.why === w.code}" title="${esc(w.hint)}">${esc(w.label)}</button>`).join('')}</div>`;
  };

  /**
   * Booklet card. it: {qid, q, ans, conf, checked, why, struck}.
   * o: {idx, n, reveal, lock, confMode:'check'|'tag'|null, tools, tag (why buttons on a revealed miss), strike (strike-out buttons)}
   */
  R.qCard = function (it, o) {
    const q = it.q, a = it.ans, rv = !!o.reveal, canStrike = !!o.strike && !rv && !o.lock, struck = new Set(canStrike ? it.struck || [] : []);
    const opts = L3.map(L => {
      const cls = rv ? (L === q.ans ? 'right' : L === a ? 'miss' : '') : struck.has(L) ? 'struck' : '';
      const mk = rv ? (L === q.ans ? `<span class="mk ok">${L === a ? '✓ Your answer' : '✓ Correct'}</span>` : L === a ? '<span class="mk no">✗ Your answer</span>' : '') : '';
      const sb = canStrike ? `<button type="button" class="strike" data-strike="${L}" data-i="${o.idx}" aria-pressed="${struck.has(L)}" aria-label="${struck.has(L) ? 'Bring back' : 'Strike out'} option ${L}" title="${struck.has(L) ? 'Bring back' : 'Strike out'} (right-click, or Shift+${L})">✕</button>` : '';
      return `<label class="opt ${cls}" data-opt="${L}" data-i="${o.idx}"><input type="radio" name="r${o.idx}" value="${L}" data-i="${o.idx}" ${a === L ? 'checked' : ''} ${o.lock || rv ? 'disabled' : ''}><span class="bub">${L}</span><span class="ot">${esc(q[L])}</span>${mk}${sb}</label>`;
    }).join('');
    let conf = '';
    if (!rv && a && o.confMode) {
      conf = `<div class="conf"><span class="lbl">${o.confMode === 'check' ? 'How sure are you?' : 'How sure? (optional)'}</span>${Object.keys(CONF).map((k, i) => `<button type="button" data-conf="${k}" data-i="${o.idx}" aria-pressed="${it.conf === k}"><kbd>${i + 1}</kbd>${CONF[k]}</button>`).join('')}${o.confMode === 'check' ? `<button type="button" data-check="${o.idx}">Check without tagging</button>` : ''}</div>`;
    }
    return `<article class="q" id="q${o.idx}" data-i="${o.idx}"><div class="qh"><span class="qn">${o.n}</span><p class="los">${esc(q.module)}${q.los ? ' · ' + esc(q.los) : ''}</p></div>
      <p class="stem">${esc(q.q)}</p><div class="opts" role="radiogroup" aria-label="Question ${o.n}">${opts}</div>${conf}
      ${rv ? `<div class="ex">${R.exHTML(q, a, it.conf)}${o.tag ? R.whyHTML(it, o.idx) : ''}${o.tools ? R.toolsHTML(it, o.idx) : ''}</div>` : ''}</article>`;
  };

  /** Wire the per-question tools inside a container whose items live in getItems(). */
  R.bindTools = function (root, getItems, rerender) {
    root.addEventListener('click', async e => {
      const b = e.target.closest('[data-act]'); if (!b || !root.contains(b)) return;
      const idx = Number(b.dataset.i), it = getItems()[idx]; if (!it) return;
      const bq = App.qById(it.qid);
      if (b.dataset.act === 'claude') return App.copy(prompt.forClaude(it.q, it.ans, it.conf), 'Copied. Paste it into a Claude chat.');
      if (!bq) return;
      if (b.dataset.act === 'flag') { bq.flagged = !bq.flagged; await App.putQuestions([bq]); rerender(idx); }
      if (b.dataset.act === 'report') {
        bq.reported = !bq.reported; await App.putQuestions([bq]); rerender(idx);
        App.toast(bq.reported ? 'Reported. It stays out of mocks and drills until you clear it.' : 'Report cleared.');
      }
      if (b.dataset.act === 'note') {
        const box = document.getElementById('note' + idx);
        box.innerHTML = `<label class="lbl" for="nt${idx}">My note</label><textarea id="nt${idx}" rows="3">${esc(bq.note || '')}</textarea><div class="acts"><button type="button" class="btn sm solid" data-savenote="${idx}">Save note</button></div>`;
        box.querySelector('textarea').focus();
      }
    });
    root.addEventListener('click', async e => {
      const b = e.target.closest('[data-savenote]'); if (!b) return;
      const idx = Number(b.dataset.savenote), it = getItems()[idx], bq = it && App.qById(it.qid); if (!bq) return;
      bq.note = document.getElementById('nt' + idx).value.trim(); await App.putQuestions([bq]); rerender(idx); App.toast('Note saved');
    });
  };

  R.barRow = function (r, label) {
    const pct = r.pct == null ? 0 : r.pct;
    return `<div class="brow"><div class="nm"><small>${esc(r.code)}</small>${esc(label || r.name)}</div><div class="track"><div class="fill ${pct < 70 ? 'low' : ''}" data-w="${pct}"></div><div class="tgt" title="70% practice target"></div></div><div class="v">${r.pct == null ? '–' : Math.round(pct) + '%'}</div><div class="v2">${r.correct}/${r.total}${r.avgSec != null ? ` · ${r.avgSec}s` : ''}</div></div>`;
  };

  // ---------------------------------------------------------------- charts
  const pending = new Map(); let seq = 0, observers = [];
  R.chart = function (draw, cls) { const id = 'c' + (++seq); pending.set(id, draw); return `<div class="fig ${cls || ''}" data-chart="${id}"><svg aria-hidden="true"></svg></div>`; };
  R.mountCharts = function (root) {
    for (const el of root.querySelectorAll('[data-chart]')) {
      const fn = pending.get(el.dataset.chart); if (!fn) continue; pending.delete(el.dataset.chart);
      const svg = el.querySelector('svg');
      const draw = () => { const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = fn(W, H); };
      draw(); const ro = new ResizeObserver(draw); ro.observe(el); observers.push(ro);
    }
  };
  R.unmountCharts = function () { observers.forEach(o => o.disconnect()); observers = []; pending.clear(); };

  /** values: accuracy % or null per bucket. */
  R.sparkline = values => (W, H) => {
    const n = values.length, x = i => 4 + i * (W - 8) / Math.max(1, n - 1), y = v => H - 4 - (v / 100) * (H - 8);
    let d = '', pen = false, dots = '';
    values.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; dots += `<circle class="dot" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.5"/>`; });
    return `<line class="t70" x1="0" x2="${W}" y1="${y(70)}" y2="${y(70)}"/><path class="ln" d="${d}"/>${dots}`;
  };
  /** days: [{day, n}], goal: number */
  R.dayBars = (days, goal) => (W, H) => {
    const padL = 28, padB = 22, w = W - padL, h = H - padB - 6, max = Math.max(goal || 0, ...days.map(d => d.n), 1);
    const bw = w / days.length, yv = v => 6 + h - (v / max) * h;
    let out = `<line class="ax" x1="${padL}" x2="${W}" y1="${6 + h}" y2="${6 + h}"/>`;
    days.forEach((d, i) => { if (!d.n) return; const bh = (d.n / max) * h; out += `<rect class="bar ${goal && d.n >= goal ? 'goal' : ''}" x="${(padL + i * bw + 1).toFixed(1)}" y="${(6 + h - bh).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${bh.toFixed(1)}" rx="2"><title>${esc(d.day)}: ${d.n}</title></rect>`; });
    if (goal) out += `<line class="gl" x1="${padL}" x2="${W}" y1="${yv(goal)}" y2="${yv(goal)}"/><text x="0" y="${yv(goal) + 4}">${goal}</text>`;
    out += `<text x="${padL}" y="${H - 4}">${esc(days[0].day.slice(5))}</text><text x="${W}" y="${H - 4}" text-anchor="end">today</text>`;
    return out;
  };

  /** Accuracy class for heatmap cells. */
  R.accClass = acc => acc == null ? 'none' : acc < 0.5 ? 'a1' : acc < 0.6 ? 'a2' : acc < 0.7 ? 'a3' : acc < 0.85 ? 'a4' : 'a5';
})();
