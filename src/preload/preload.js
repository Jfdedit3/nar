'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Liste blanche : le renderer ne peut appeler que ces canaux.
const INVOKE = new Set([
  'settings:status', 'settings:testCatalog', 'settings:setTmdbToken', 'settings:clearTmdbToken', 'settings:setProvider', 'settings:setApiKey', 'settings:clearApiKey', 'settings:setDiscordClientId',
  'catalog:list', 'catalog:search', 'catalog:detail', 'catalog:seasons', 'catalog:episodes',
  'library:favorites:list', 'library:favorites:toggle', 'library:history:list', 'library:history:clear',
  'library:progress:save', 'sources:forEpisode',
  'auth:discord:login', 'auth:discord:logout', 'app:openExternal',
  'updates:check', 'updates:install',
]);

const EVENTS = new Set(['update:status']);

contextBridge.exposeInMainWorld('projecteur', {
  invoke: (channel, ...args) => {
    if (!INVOKE.has(channel)) return Promise.resolve({ ok: false, error: { code: 'forbidden', message: 'Canal refusé.' } });
    return ipcRenderer.invoke(channel, ...args);
  },
  on: (channel, callback) => {
    if (!EVENTS.has(channel)) return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});

