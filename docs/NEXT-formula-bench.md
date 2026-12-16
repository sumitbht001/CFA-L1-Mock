# v1.2.0: Formula Bench integration (work in progress)

Branch: `claude/formula-bench`. Goal: build the Finance Formula Bench into CFA L1 Mock as a native, offline, booklet-themed part of the app.

## Done
- `scripts/import-formula-bench.js <Finance_Formula_Bench.html>` copies the bench's `/*DATA*/…/*ENDDATA*/` block word for word into `app/js/core/formula-data.js`. It refuses the block if it touches the page, the network, storage or eval.
- `app/js/core/formula-data.js` is generated and exports `{CAT, F, TOP, MOD, L2T, DRILLOUT, DRILLFIX, BA}`.
  - 162 formulas: 129 L1, 17 P, 16 L2.
  - 94 formulas have BA II Plus keystrokes.
  - Loads in strict mode.
- Checked: every formula computes finite results with its default inputs (262 outputs), and no reference is dangling.

## Next
1. **`app/js/core/formulas.js`** (UMD `formulas`, deps `util`, `config`, `formulaData`): a pure engine ported from the bench HTML (lines 749–962).
   - Calculation and output: values, compute, fmt, the Excel `layout`/`tsv`/`benchTSV`, BA steps.
   - Search, filter and grouping. Topic keys map to the app's codes: qm→QM, ec→ECO, cf→CF, fsa→FSA, eq→EQ, fi→FI, dv→DER, al→ALT, pc→PM.
   - Speed drill: jit, drillPick, tolerance max(0.5%, 0.02 for %, 1 for bp, 0.005).
   - `reconcile`.
   - `QM_LINKS` (module code → formula ids), `linksFor(q)` and `modulesFor(fid)`.
   - A formula-fluency Leitner schedule.
2. **`test/formulas.test.js`** covering:
   - integrity
   - layout leaves no `{placeholder}`
   - BA steps run
   - search
   - drill tolerance
   - reconciler
   - links valid against `config.TREE`
   - SRS
   - parser `formulas` field
3. **`app/js/ui/formulas.js`:** a new "Formulas" tab between Mistakes and Bank.
   - Modes: Formulas, Speed drill, Workbench, Reconciler.
   - CSS uses an `fx-` prefix, because names like .tabs, .keys, .seg, .chip and .xbar already exist.
   - No inline styles: widths go through `data-w`.
   - State is kept in kv `formulaBench`, and drill stats in kv `formulaStats`.
   - Copying uses `App.copy`.
4. **Wiring:**
   - Formula chips in `R.exHTML` open a popup calculator through `App.openFormula(id)`, but not during an exam.
   - Mistakes: "Speed-drill these formulas" for Calc misses.
   - Dashboard: a "Formula speed" card.
   - Parser: a `formulas` field (aliases formula, fx; at most 6 ids) added to `PACK_FIELDS`.
   - `prompt.askForMore` lists the linked formula ids.
5. **Checks and release:**
   - e2e section for the Formulas tab.
   - Header at 1100 px wide with 9 tabs.
   - Offline net-log audit.
   - Version 1.2.0, README and RELEASE_NOTES.
   - Push the branch and ask before merging to main. The user publishes the release v1.2.0 from GitHub Releases.

## To tell the user
- The bench's 2027 weights differ from Settings: DER 6–9% here vs 5–8% in Settings, and ALT 6–9% vs 7–10%. Offer to update Settings.
- "mod setup" was read as the mock app.
