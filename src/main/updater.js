'use strict';

/**
 * Mises à jour automatiques via electron-updater (GitHub Releases, configuré dans
 * package.json > build.publish). Inactif hors version empaquetée. La version portable
 * ne se met pas à jour seule : elle affiche simplement qu'une version est disponible.
 */
function setupUpdater({ app, send, log = console }) {
  if (!app.isPackaged) return { check: async () => ({ skipped: 'dev' }) };
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = log;

  autoUpdater.on('checking-for-update', () => send('update:status', { state: 'checking' }));
  autoUpdater.on('update-available', (info) => send('update:status', { state: 'available', version: info.version }));
  autoUpdater.on('update-not-available', () => send('update:status', { state: 'none' }));
  autoUpdater.on('download-progress', (p) => send('update:status', { state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info) => send('update:status', { state: 'ready', version: info.version }));
  autoUpdater.on('error', (err) => send('update:status', { state: 'error', message: err.message }));

  return {
    check: async () => {
      try {
        await autoUpdater.checkForUpdates();
        return { ok: true };
      } catch (err) {
        return { ok: false, message: err.message };
      }
    },
    installNow: () => autoUpdater.quitAndInstall(),
  };
}

module.exports = { setupUpdater };
