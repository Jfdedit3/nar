'use strict';
/**
 * Grave l'icône de l'application dans un exécutable Windows (PE) sans Wine ni rcedit.
 * Utilisé par le hook afterPack d'electron-builder et après la compilation de la version portable.
 */
const fs = require('node:fs');
const { NtExecutable, NtExecutableResource, Resource, Data } = require('resedit');

function setExeIcon(exePath, icoPath) {
  const exe = NtExecutable.from(fs.readFileSync(exePath));
  const res = NtExecutableResource.from(exe);
  const iconFile = Data.IconFile.from(fs.readFileSync(icoPath));
  // ID 1 : icône principale utilisée par l'Explorateur et les raccourcis.
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    1,
    1033,
    iconFile.icons.map((i) => i.data),
  );
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
}

module.exports = { setExeIcon };

if (require.main === module) {
  const [exe, ico] = process.argv.slice(2);
  if (!exe || !ico) {
    console.error('usage: node scripts/exe-icon.js <fichier.exe> <icone.ico>');
    process.exit(1);
  }
  setExeIcon(exe, ico);
  console.log(`icône appliquée : ${exe}`);
}
