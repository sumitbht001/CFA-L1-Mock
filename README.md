# CFA L1 Mock

An offline Windows desktop app for CFA Level I practice: drills, Quant mocks, mistake review and analytics, in the printed answer-sheet look of the "CFA Practice Booklet" artifact.

It never goes online. Fonts are bundled, pages are served from inside the app with a strict Content Security Policy, and every web request is blocked.

## Install

- **Installer:** run `CFA-L1-Mock-Setup-1.0.0.exe`. It adds Start menu and desktop shortcuts, and you can pick the install folder.
- **Portable:** run `CFA-L1-Mock-Portable-1.0.0.exe` from anywhere. Nothing is installed.

The exes are not code-signed, so Windows SmartScreen may say "Windows protected your PC". Click **More info**, then **Run anyway**.

## Where your data lives

| What | Where |
|---|---|
| Questions, answers, attempts, settings | `%APPDATA%\CFA L1 Mock` |
| Automatic backups (after every import, once a day, last 30 kept) | `Documents\CFA L1 Mock\backups` |

Uninstalling or reinstalling does not delete either folder. The installed and portable versions share the same data.

## Build it yourself (Windows)

Install [Node.js](https://nodejs.org) 20 or newer (LTS). Then, in a terminal in this folder:

```bat
npm install
npm test
npm run dist
```

The output goes to the `dist` folder:

- `dist\CFA-L1-Mock-Setup-1.0.0.exe` (installer)
- `dist\CFA-L1-Mock-Portable-1.0.0.exe` (portable)

To try the app without building, run `npm start`.

## Rebuilding after changes, without losing data

1. Edit the files: `app\` is the interface, `app\js\core\` the logic, `main\` the desktop shell.
2. Raise `"version"` in `package.json` (for example `1.0.0` to `1.0.1`).
3. Run `npm test`, then `npm run dist`.
4. Run the new `CFA-L1-Mock-Setup-1.0.1.exe`. It upgrades in place.

Your data stays put because it lives in `%APPDATA%\CFA L1 Mock`, not in the program folder. For extra safety, use **Settings → Back up now** before upgrading. **Settings → Restore from a backup** brings any backup back.

Keep the `appId` (`com.cfal1mock.app`) and the product name the same. Changing either makes Windows treat the build as a different app with a different data folder.

## Building on Linux or macOS

`npm run dist:from-linux` builds the same two exes without Wine. It uses electron-builder's own JavaScript reader to extract the NSIS uninstaller, the same one electron-builder uses on macOS.

## Everyday changes without code

- **Topics:** Settings → Topics and exam weights. Switch a topic on, edit its weight range, then add its chapters in the module tree.
- **Chapters and modules:** Settings → Module tree. Renaming a module code retags its questions.
- **Questions:** Import tab (paste JSON Lines). Use "Ask Claude for more" to get a ready-made prompt.

## Tests

- `npm test` runs the unit tests: import parser, mock assembly, scoring, timer, spaced repetition, backup and restore.
- `test\e2e\clickthrough.js` drives the real app end to end. It is optional and needs `npm i -D playwright`. It uses its own data folder.

## Notes

- **Exam weights are unverified.** CFA Institute's official 2027 Level I weights could not be confirmed when this app was built. Check them in Settings against cfainstitute.org.
- **Readiness is a practice estimate,** not a pass prediction. CFA Institute publishes no fixed pass mark.
- **The daily reminder** shows while the app is open (minimised is fine). Turn on "Open CFA L1 Mock minimised when I sign in" to keep it working.
- **Portable notifications:** Windows may not show them for the portable exe, because it has no Start menu shortcut. The installed version shows them.
