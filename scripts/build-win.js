/* Build the Windows installer (NSIS) and portable exe.
   On Windows, `npm run dist` is all you need; this script is for building them from Linux or macOS.
   There, electron-builder normally runs the NSIS uninstaller stub under Wine to pull the uninstaller out of it.
   This script makes it use electron-builder's own JavaScript reader for that step instead (the one it already
   uses on macOS), so no Wine is needed. */
'use strict';
const macosVersion = require('app-builder-lib/out/util/macosVersion');
if (process.platform !== 'win32') macosVersion.isMacOsCatalina = () => true;
const { build, Platform, Arch } = require('electron-builder');

build({ targets: Platform.WINDOWS.createTarget(['nsis', 'portable'], Arch.x64), publish: 'never' })
  .then(files => { console.log('\nBuilt:\n' + files.filter(f => f.endsWith('.exe')).join('\n')); })
  .catch(e => { console.error(e); process.exit(1); });
