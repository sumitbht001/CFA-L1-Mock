# CFA L1 Mock

An offline Windows desktop app for CFA Level I practice: drills, subject mocks, a full mock, mistake review and analytics, in the printed answer-sheet look of the "CFA Practice Booklet" artifact.

It never goes online. Fonts are bundled, pages are served from inside the app with a strict Content Security Policy, and every web request is blocked.

## Install

Download the newest exes from this repository's **Releases** page (on GitHub: **Releases** in the right-hand column, then **Assets**).

- **Installer:** run `CFA-L1-Mock-Setup-x.y.z.exe`. It adds Start menu and desktop shortcuts, and you can pick the install folder. Running a newer installer over an older version upgrades it in place.
- **Portable:** run `CFA-L1-Mock-Portable-x.y.z.exe` from anywhere. Nothing is installed.

The exes are not code-signed, so Windows SmartScreen may say "Windows protected your PC". Click **More info**, then **Run anyway**.

## Where your data lives

| What | Where |
|---|---|
| Questions, answers, attempts, settings | `%APPDATA%\CFA L1 Mock` |
| Automatic backups (after every import, once a day, last 30 kept) | `Documents\CFA L1 Mock\backups` |

Uninstalling or reinstalling does not delete either folder. The installed and portable versions share the same data.

## Exam tools and mistakes (1.1)

- **Strike out an option** in drills and mocks: right-click it, click its small ✕, or press Shift+A/B/C. Strikes survive moving between questions, closing and resuming.
- **Tag each miss** with why it happened: Concept, Calc, Misread, Rushed or Careless. Tag in a drill after the answer is shown, or on the results page.
- **Mistakes tab:** every missed question, filterable by reason, chapter and whether it is fixed yet, with **Drill these mistakes**. A miss counts as fixed once you get that question right later.
- **Dashboard:** "Why I miss, last 4 weeks" shows the mix of reasons.

## Formulas (1.2)

The **Formulas** tab holds the Finance Formula Bench: 162 formulas (129 for Level I, in curriculum order under the exam's topics).

- **Each formula** has a live calculator, its **BA II Plus** keystrokes step by step, a ready **Excel** block (cell references or named ranges; copy it and paste into A1), and notes on the trap to avoid.
- **Speed drill:** fresh numbers for one formula at a time against the 90-second pace. Each formula keeps its own review schedule: a miss comes back tomorrow, a fast right answer moves it up a box. Drill the current list, the ones due, or the formulas behind your mistakes.
- **Workbench:** stack several Excel blocks and copy them as one sheet. **Reconciler:** every FCFF and FCFE route from one set of numbers, with the mismatch pointed out.
- **Linked to your questions:** solutions show chips for the formulas a question uses; a chip opens a small calculator (never during a mock). **Practise questions** on a formula drills the questions that use it. Calc misses in the Mistakes tab show their formulas, with **Speed-drill their formulas**. The dashboard has a **Formula speed** card.
- Quant questions link by module. For other topics, add `"formulas": ["id"]` to a question's import line (Ask Claude prompts already ask for it). Each formula's id is at the foot of its Notes tab.
- Saved inputs, the workbench and drill results are in the database, so backups and restores include them.
- **Updating the formulas** from a newer Formula Bench file: `node scripts/import-formula-bench.js "Finance_Formula_Bench.html"`, then `npm test`. The script copies only the formula data, and refuses it if it reaches for the network, the page or storage.

## The 1.3 look

- **Glass and coral:** see-through panels over soft light, in light and dark. Only the sidebar, the drill bar and dialogs blur what is behind them live; the cards do not need it, which keeps scrolling at the speed of the screen. Turning off Windows **Transparency effects** gives solid panels.
- **Sidebar:** sections are grouped (Study, Fix mistakes, Questions), with Settings at the foot and the days to your exam under it. In a small window the sidebar folds to icons; hover for names.
- **Home** opens on today: days to the exam, what is due, one clear next step, and a ring for your daily goal. Below it are four tiles (due, streak, last mock, readiness), the heatmap with what to focus on next, and progress charts behind tabs.
- **Settings:** topic weights and the module tree are folded away until you open them.
- **Questions and mocks keep the printed booklet look:** white paper, pencil bubbles and the navigator, unchanged.

## Sharing questions

- **Bank → Share these questions…** saves the questions in the current filter as a `.jsonl` file. It holds questions only: no answers you gave, notes, flags or progress.
- **Import → Open a file…** loads such a file into the preview. Questions already in the bank are marked as duplicates and skipped.
- **Every subject is ready:** the module lists for all ten topics are built in, so questions for any of them can be saved straight away. A line's `module` can be the code (`FI-1.14`) or the title (`Credit Risk`). Saving switches the topic on.
- **Other modules:** if the questions name modules the app doesn't have, the preview offers **Create these modules**. Each one can instead go to a module you already have, or be skipped.

## Exam day

**Mocks → Begin exam day** runs the whole exam in one sitting: a short introduction (not timed), session 1 (90 questions, 135 minutes), an optional 30-minute break, session 2, then your result.

- The screen is plain and always light, like a test centre's: a clock, one question at a time, **Flag**, right-click to cross out, **Highlight** for text you drag over, a **Question list** with filters (unanswered, answered, flagged), and **Finish**, which asks first. A finished session cannot be opened again.
- It gives no hints: no subject or learning outcome, no pace, no confidence buttons and no shortcut keys. The practice screen keeps all of those.
- A subject mock can use the same screen: choose **Screen: Exam day** before you begin.
- If you close the app, the clock stops and you can resume from Home. Results count like any other mock.
- The order, times and tools follow what CFA Institute and prep providers have published about the exam. The design is this app's own; the real screen will look different.

## Colours

**Settings → Colour** switches between **Coral** (the default) and **Blue**, each in light and dark. In Coral, right answers are blue and wrong ones coral, as before. In Blue, right answers are green and wrong ones red, because blue is already the colour of the buttons. Exam day looks the same in both.

## Question checks

A score is only as good as the questions. **Bank → Question checks** reads your whole bank on this computer and lists what looks wrong:

- **The key may be wrong:** the working names another letter, ends at the number of another choice, a note explains why the keyed choice is wrong, or two choices are the same.
- **You and the key disagree:** you chose the same other answer at least twice and marked it Sure.
- **Something is missing or mixed up:** hardly any working, only one wrong choice explained, notes that look swapped, or an exhibit that is not in the text.
- **Nearly the same as another**, and **Not how the exam asks** (EXCEPT, "all of the above", a right answer that is much longer than the others).

For each one: **Edit** it, press **Looks fine** (it stays checked until its text or key changes), **Copy for Claude** to have the key double-checked, or **Report wrong key** to keep it out of mocks and drills. It also says when one letter, or the longest choice, is right too often. The import preview shows the same remarks before you save.

The checks find contradictions and gaps. They cannot tell whether the finance is right or whether a question is at exam level; only the curriculum, an official mock or a person can. In our own trial with 70 good questions and 140 copies with a wrong key, every wrong key was found when the notes on the wrong choices were there, and half without them; one good question got a remark.

## Subject mocks (1.6)

- **Mocks** lists all ten subjects. Pick one, choose 22 questions (33:00) or 45 (1:07:30), and begin. Every mock runs at the exam's 90 seconds a question.
- Questions come only from modules you have studied, spread over them, unseen ones first. The start screen shows how many each module gives. If the bank is short you can start with what is there, and the time shrinks to match.
- Each row shows the score of your last mock in that subject. A finished mock is saved under the subject's name.
- In the code, Quant keeps its own kinds (`quant`, `long`) so older attempts and saved setups still work. The other subjects use `subject` and `subjectLong`, with the topic in the attempt's `config`.

## Subjects first (1.5)

- **Home** lists all ten subjects in exam order, with or without questions. Each row shows your accuracy and a strip with one block per module. Open a row for its modules: Quant by chapter, the others by name. Open rows stay open next time. A module without questions takes you to **Ask Claude for more** for that module.
- **Drill** lists the same ten subjects. A subject's box ticks everything in it; open the row to pick single chapters (or modules, under **Modules**).
- **Progress, results, and the Bank and Mistake log filters** go by subject too.

## Module lists (1.4)

Quantitative Methods follows the course's lecture numbers (1.0 to 1.9C). Each other topic is one chapter holding CFA Institute's 2027 Level I learning modules in the topic outline's order: `ETH-1.1` to `ETH-1.10`, `ECO-1.1` to `1.8`, `FSA-1.1` to `1.12`, `CF-1.1` to `1.7`, `EQ-1.1` to `1.12`, `FI-1.1` to `1.19`, `DER-1.1` to `1.10`, `ALT-1.1` to `1.7`, `PM-1.1` to `1.6`. They are in `app/js/core/config.js`.

An app upgraded from an older version gets these lists once. Chapters you made yourself are kept as they are, and ones you delete later stay deleted.

## Releasing a new version (GitHub)

1. Raise `"version"` in `package.json` and `package-lock.json` (for example `1.1.0` to `1.1.1`).
2. Write `RELEASE_NOTES.md`: it becomes the text of the release page.
3. Commit and push to `main`.
4. On GitHub, open **Releases → Draft a new release**. Under **Choose a tag**, type `v1.1.1` and pick **Create new tag on publish** (target `main`), then **Publish release**. The description can stay empty. Pushing the tag from a terminal works too: `git tag v1.1.1`, then `git push origin v1.1.1`.

The new tag starts the **Release** workflow on Windows: unit tests, a check that the tag matches the version, the build, and the click-through test against the built app. If all pass, it attaches both exes to the release and fills in its text from `RELEASE_NOTES.md`. Its screenshots are attached to the workflow run. **Actions → Release → Run workflow** builds the exes without publishing them.

The **CI** workflow runs the unit tests on every push.

## Build it yourself (Windows)

Install [Node.js](https://nodejs.org) 22 or newer (LTS). Then, in a terminal in this folder:

```bat
npm install
npm test
npm run dist
```

The output goes to the `dist` folder:

- `dist\CFA-L1-Mock-Setup-x.y.z.exe` (installer)
- `dist\CFA-L1-Mock-Portable-x.y.z.exe` (portable)

To try the app without building, run `npm start`.

## Rebuilding after changes, without losing data

1. Edit the files: `app\` is the interface, `app\js\core\` the logic, `main\` the desktop shell.
2. Raise `"version"` in `package.json` (for example `1.1.0` to `1.1.1`).
3. Run `npm test`, then `npm run dist`.
4. Run the new `CFA-L1-Mock-Setup-1.1.1.exe`. It upgrades in place.

Your data stays put because it lives in `%APPDATA%\CFA L1 Mock`, not in the program folder. For extra safety, use **Settings → Back up now** before upgrading. **Settings → Restore from a backup** brings any backup back.

Keep the `appId` (`com.cfal1mock.app`) and the product name the same. Changing either makes Windows treat the build as a different app with a different data folder.

## Building on Linux or macOS

`npm run dist:from-linux` builds the same two exes without Wine. It uses electron-builder's own JavaScript reader to extract the NSIS uninstaller, the same one electron-builder uses on macOS.

## Everyday changes without code

- **Topics:** Settings → Topics and exam weights. Every topic always shows on Home and in Drill. Quick drills use the active ones; importing questions for a topic makes it active. The full mock needs all ten active, and follows the exam's two halves: Ethics to Corporate Finance in session 1, Equities to Portfolio Management in session 2. You can also edit each weight range.
- **Chapters and modules:** Settings → Module tree. Renaming a module code retags its questions.
- **Questions:** Import tab (paste JSON Lines). Use "Ask Claude for more" to get a ready-made prompt.

## Tests

- `npm test` runs the unit tests: import parser, mock assembly, scoring, timer, spaced repetition, backup and restore, mistake tags and question packs.
- `test\e2e\examday.js` does the same as the script below for exam-day mode, colours and question checks; the two can run at the same time.
- `test\e2e\clickthrough.js` drives the real app end to end. It is optional and needs `npm i --no-save playwright`. It uses its own data folders, and `E2E_OUT` sets where its screenshots go. Give it what to run: a built exe (`node test\e2e\clickthrough.js "dist\win-unpacked\CFA L1 Mock.exe"`), or the Electron binary followed by this folder to test the source.

## Notes

- **Exam weights** are CFA Institute's 2027 Level I ranges as of December 2026, taken from search results because the page could not be opened from the build machine. Compare them once in Settings with cfainstitute.org. Version 1.6 corrected Derivatives and Alternative Investments to 6–9%; ranges you edited yourself are left alone.
- **Readiness is a range, not a pass prediction.** It counts only the first time you meet a question, in a session of a timed mock you answered at least half of; drills, retakes and questions met before are left out. Newer answers weigh more. Subjects without enough answers count as guessing at the low end and as 85% right at the high end, so the range stays wide until every subject is tested. If you correct a wrong key in the Bank, earlier answers are marked with the new key. It stays blank until there are 60 such questions, on subjects worth half the exam. Click the tile on Home to see how it is worked out. CFA Institute does not publish the percentage needed to pass; 70% is a practice target.
- **The daily reminder** shows while the app is open (minimised is fine). Turn on "Open CFA L1 Mock minimised when I sign in" to keep it working.
- **Portable notifications:** Windows may not show them for the portable exe, because it has no Start menu shortcut. The installed version shows them.
