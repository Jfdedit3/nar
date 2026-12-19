import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const dir = join(root, 'upstream');
const patch = join(root, 'patches', 'nartya-projecteur.patch');
const upstream = 'https://github.com/NartyaTeam/nartya.git';
const revision = 'c4eedf4661a8d6ca68aeefaf887ad0e3f4c383ee';

function git(args, cwd = root) {
  const result = spawnSync('git', args, { cwd, stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Échec de git ' + args[0]);
}

if (existsSync(dir)) {
  throw new Error('Le dossier desktop/upstream existe déjà. Conservez vos modifications avant de le supprimer.');
}
git(['init', dir]);
git(['config', 'core.autocrlf', 'false'], dir);
git(['remote', 'add', 'origin', upstream], dir);
git(['fetch', '--depth', '1', 'origin', revision], dir);
git(['checkout', '--detach', 'FETCH_HEAD'], dir);
const normalizedPatch = join(dir, '.git', 'z4.patch');
writeFileSync(normalizedPatch, readFileSync(patch, 'utf8').replace(/\r\n/g, '\n'));
git(['apply', '--check', normalizedPatch], dir);
git(['apply', normalizedPatch], dir);
const install = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm',
  ['install', '--prefix', '.brand-tools', '--no-save', '--no-package-lock', '@resvg/resvg-js@2.6.2'],
  { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (install.status !== 0) throw new Error('Installation du générateur d’icônes impossible.');
const render = spawnSync(process.execPath, [join(root, 'render-icons.mjs'), dir], { stdio: 'inherit' });
if (render.status !== 0) throw new Error('Génération des icônes impossible.');
console.log('Client z4 Anime préparé dans desktop/upstream.');
