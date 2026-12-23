'use strict';
const $ = id => document.getElementById(id);
const invoke = (command, args = {}) => window.__TAURI__.core.invoke(command, args);
let local = null;
let remote = null;
let busy = false;

function compare(a, b) {
  const parse = s => /^\d+\.\d+\.\d+$/.test(s || '') ? s.split('.').map(Number) : null;
  const x = parse(a), y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}
function message(text, error = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', error);
}
function render() {
  $('installed').textContent = local ? (local.version || 'Version inconnue') : 'Non installé';
  $('latest').textContent = remote ? remote.version : 'Indisponible';
  const order = local && remote ? compare(local.version, remote.version) : null;
  $('primary').textContent = local ? 'Lancer z4 Anime' : 'Installer';
  $('primary').disabled = busy || (!local && !remote);
  $('update').textContent = local && order === null ? 'Réinstaller' : 'Mettre à jour';
  $('update').disabled = busy || !local || !remote || (order !== null && order >= 0);
  $('remove').disabled = busy || !local;
  $('refresh').disabled = busy;
}
async function refresh() {
  try { local = await invoke('installed'); }
  catch (e) { message(String(e), true); }
  render();
  try {
    remote = await invoke('latest');
    message(local && compare(local.version, remote.version) === -1
      ? 'Une mise à jour est disponible.' : 'Bibliothèque actualisée.');
  } catch (e) {
    remote = null;
    message('Vérification GitHub impossible : ' + String(e), true);
  }
  render();
}
async function operation(fn) {
  if (busy) return;
  busy = true; render();
  try { await fn(); }
  catch (e) { message(String(e), true); }
  finally { busy = false; $('progress').hidden = true; render(); }
}
async function install() {
  if (!remote) return;
  $('progress').value = 0; $('progress').hidden = false;
  message('Téléchargement et vérification de l’installateur…');
  await invoke('install', {tag: remote.tag});
  local = await invoke('installed');
  message(local ? 'Installation terminée.' : 'Installateur terminé. Actualise pour vérifier l’installation.');
}
$('primary').onclick = () => operation(async () => {
  if (local) { await invoke('launch'); message('z4 Anime a été lancé.'); }
  else await install();
});
$('update').onclick = () => operation(install);
$('remove').onclick = () => {
  if (!window.confirm('Désinstaller z4 Anime ?')) return;
  operation(async () => {
    message('Désinstallation en cours…');
    await invoke('uninstall');
    local = await invoke('installed');
    message(local ? 'z4 Anime est toujours détecté.' : 'Désinstallation terminée.');
  });
};
$('refresh').onclick = () => operation(refresh);
window.addEventListener('DOMContentLoaded', async () => {
  await window.__TAURI__.event.listen('install-progress', event => { $('progress').value = event.payload; });
  await operation(refresh);
  setInterval(() => { if (!busy) operation(refresh); }, 6 * 60 * 60 * 1000);
});
