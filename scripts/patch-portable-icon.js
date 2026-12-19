'use strict';
// Après la compilation : applique l'icône à la version portable (exécutable autonome).
const fs = require('node:fs');
const path = require('node:path');
const { setExeIcon } = require('./exe-icon');

const dist = path.join(__dirname, '..', 'dist');
const ico = path.join(__dirname, '..', 'assets', 'icon.ico');
const portables = fs.existsSync(dist) ? fs.readdirSync(dist).filter((f) => /portable\.exe$/i.test(f)) : [];
if (!portables.length) {
  console.error('Aucune version portable trouvée dans dist/.');
  process.exit(1);
}
for (const f of portables) {
  setExeIcon(path.join(dist, f), ico);
  console.log(`icône appliquée à dist/${f}`);
}
