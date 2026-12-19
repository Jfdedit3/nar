'use strict';

const path = require('node:path');
const { app, BrowserWindow, ipcMain, session, shell, safeStorage } = require('electron');

const { Database } = require('./db');
const { SecretStore } = require('./secrets');
const { CatalogClient, DEFAULT_BASE_URL } = require('./catalog');
const { TmdbCatalog } = require('./tmdb');
const { loadSources } = require('./sources');
const { DiscordAuth } = require('./discord');
const { registerIpc } = require('./ipc');
const { setupUpdater } = require('./updater');

const APP_VERSION = app.getVersion();
let mainWindow = null;
let updater = null;

if (!app.requestSingleInstanceLock()) {
  // Une instance tourne déjà : elle reçoit l'événement 'second-instance'.
  app.exit(0);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    title: 'Projecteur',
    backgroundColor: '#0d0f14',
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => win.show());
  // Aucune navigation ni fenêtre enfant hors de l'app : les liens s'ouvrent dans le navigateur.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  return win;
}

function applySecurityHeaders() {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' https: http: data:",
    "media-src 'self' https: http: blob:",
    "connect-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
  // Pas de demandes de permission (caméra, micro, géolocalisation…).
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
}

/**
 * Stockage de test UNIQUEMENT : activé par PROJECTEUR_E2E_INSECURE_STORAGE=1 et refusé
 * dans une version empaquetée. Il n'appelle pas le chiffrement système ; le produit
 * utilise DPAPI (safeStorage) et refuse d'écrire sans lui.
 */
function selectStorage() {
  if (process.env.PROJECTEUR_E2E_INSECURE_STORAGE === '1' && !app.isPackaged) {
    console.warn('[projecteur] stockage de TEST non chiffré actif (PROJECTEUR_E2E_INSECURE_STORAGE)');
    return {
      isEncryptionAvailable: () => true,
      encryptString: (s) => Buffer.from(String(s), 'utf8'),
      decryptString: (b) => b.toString('utf8'),
    };
  }
  return safeStorage;
}

function bootstrap() {
  const userData = app.getPath('userData');
  const db = new Database(path.join(userData, 'projecteur.db'));
  const secrets = new SecretStore({ file: path.join(userData, 'secrets.json'), safeStorage: selectStorage() });
  const sourcesFile = path.join(userData, 'sources.json');
  const cache = {
    get: (key) => db.cacheGet(key),
    set: (key, value, ttl) => db.cacheSet(key, value, ttl),
  };
  const catalog = new CatalogClient({
    baseUrl: process.env.PROJECTEUR_API_BASE || DEFAULT_BASE_URL,
    getApiKey: () => secrets.get('apiKey'),
    cache,
  });

  const tmdb = new TmdbCatalog({ getToken: () => secrets.get('tmdbToken'), cache });

  const services = {
    tmdb,
    db,
    secrets,
    catalog,
    DiscordAuth,
    sourcesFile,
    version: APP_VERSION,
    getSources: () => loadSources(sourcesFile),
    openExternal: (url) => shell.openExternal(url),
  };
  registerIpc({ ipcMain, services });

  app.on('before-quit', () => db.close());
  return services;
}

app.whenReady().then(() => {
  applySecurityHeaders();
  bootstrap();
  mainWindow = createWindow();
  updater = setupUpdater({
    app,
    send: (channel, payload) => mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.send(channel, payload),
    log: console,
  });
  ipcMain.handle('updates:check', () => updater.check());
  ipcMain.handle('updates:install', () => updater.installNow && updater.installNow());
  if (app.isPackaged) updater.check();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});


