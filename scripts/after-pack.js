'use strict';
// Hook electron-builder (afterPack) : applique l'icône à l'exécutable avant la création de l'installateur.
const path = require('node:path');
const { setExeIcon } = require('./exe-icon');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exe = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  setExeIcon(exe, path.join(__dirname, '..', 'assets', 'icon.ico'));
  console.log(`[afterPack] icône appliquée à ${exe}`);
};
