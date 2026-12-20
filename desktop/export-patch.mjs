// Régénère desktop/patches/nartya-projecteur.patch à partir des modifications de desktop/upstream.
// À lancer après avoir modifié le client amont : `node desktop/export-patch.mjs`.
// Le patch est relu par prepare.mjs après chaque téléchargement de la révision amont, ce qui
// rend les corrections persistantes lors d'une reconstruction.
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const dir = join(root, 'upstream');
const patch = join(root, 'patches', 'nartya-projecteur.patch');
const revision = 'c4eedf4661a8d6ca68aeefaf887ad0e3f4c383ee';

if (!existsSync(join(dir, '.git'))) {
  throw new Error('desktop/upstream introuvable : lancez d’abord node desktop/prepare.mjs');
}

function git(args) {
  const result = spawnSync('git', args, { cwd: dir, maxBuffer: 512 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`Échec de git ${args[0]} : ${result.stderr}`);
  return result.stdout.toString('utf8');
}

// Ajoute aussi les nouveaux fichiers ; les fichiers ignorés (.env, node_modules, dist) restent exclus.
git(['add', '-A']);
// Exclus : les icônes et écrans de démarrage, ainsi que les XML de lanceur, sont régénérés par
// render-icons.mjs à chaque préparation. Les inclure dupliquerait ce que le script écrit déjà.
const generated = [
  ':(exclude)*.png',
  ':(exclude)*.ico',
  ':(exclude)*.icns',
  ':(exclude)android/app/src/main/res/values/z4_colors.xml',
  ':(exclude)android/app/src/main/res/mipmap-anydpi-*/ic_launcher*.xml',
];
const diff = git(['diff', '--cached', '--no-color', revision, '--', '.', ...generated]);
if (!diff.trim()) throw new Error('Aucune modification à exporter.');
// Même normalisation que prepare.mjs : le patch est stocké en fins de ligne LF.
writeFileSync(patch, diff.replace(/\r\n/g, '\n'));
console.log(`Patch écrit : ${patch} (${diff.split('\n').length} lignes).`);
