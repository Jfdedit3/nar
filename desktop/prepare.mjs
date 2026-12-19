import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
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
git(['remote', 'add', 'origin', upstream], dir);
git(['fetch', '--depth', '1', 'origin', revision], dir);
git(['checkout', '--detach', 'FETCH_HEAD'], dir);
git(['apply', '--check', patch], dir);
git(['apply', patch], dir);
console.log('Client Projecteur préparé dans desktop/upstream.');
