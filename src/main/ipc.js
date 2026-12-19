'use strict';

const { CatalogError } = require('./catalog');
const { sourcesFor } = require('./sources');

const ALLOWED_URL_PROTOCOLS = ['https:', 'http:'];

/**
 * Enregistre les canaux IPC. Chaque canal est listé dans la preload (liste blanche) et
 * valide ses arguments : le renderer n'a jamais accès à Node ni aux secrets.
 */
function registerIpc({ ipcMain, services }) {
  const { db, secrets, catalog, tmdb, DiscordAuth, getSources, openExternal } = services;
  const providerFor = (slug) => /^tmdb-[mt]-[1-9]\d{0,9}$/.test(String(slug)) ? tmdb : catalog;

  const handle = (channel, fn) => ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      const code = err instanceof CatalogError ? err.code : (err.code || 'error');
      return { ok: false, error: { code, message: err.message || 'Erreur inconnue' } };
    }
  });

  let discordLoginPending = false;

  // --- réglages et secrets ---
  handle('settings:status', () => ({
    hasApiKey: secrets.has('apiKey'),
    hasTmdbToken: secrets.has('tmdbToken'),
    provider: db.getSetting('catalogProvider', 'nartya'),
    secureStorage: secrets.available(),
    discordClientId: db.getSetting('discordClientId', process.env.PROJECTEUR_DISCORD_CLIENT_ID || ''),
    discordUser: db.getSetting('discordUser', null),
    sourcesFile: services.sourcesFile,
    sourcesCount: getSources().sources.length,
    sourcesWarnings: getSources().warnings,
    version: services.version,
  }));

  handle('settings:setApiKey', async (key) => {
    const value = String(key || '').trim();
    if (!/^nk_[A-Za-z0-9_-]{8,200}$/.test(value)) throw new Error('Format de clé invalide (attendu : nk_…).');
    secrets.set('apiKey', value);
    return { hasApiKey: true };
  });

  handle('settings:setTmdbToken', (token) => {
    const value = String(token || '').trim();
    if (!/^[A-Za-z0-9._-]{20,2048}$/.test(value)) throw new Error('Jeton de lecture TMDB invalide.');
    secrets.set('tmdbToken', value);
    return { hasTmdbToken: true };
  });
  handle('settings:clearTmdbToken', () => { secrets.delete('tmdbToken'); return true; });
  handle('settings:setProvider', (provider) => {
    if (!['nartya', 'tmdb'].includes(provider)) throw new Error('Catalogue invalide.');
    db.setSetting('catalogProvider', provider);
    return provider;
  });

  handle('settings:clearApiKey', () => {
    secrets.delete('apiKey');
    return { hasApiKey: false };
  });

  handle('settings:setDiscordClientId', (id) => {
    const value = String(id || '').trim();
    if (value && !/^\d{5,25}$/.test(value)) throw new Error('Identifiant d’application Discord invalide.');
    db.setSetting('discordClientId', value);
    return { discordClientId: value };
  });

  handle('settings:testCatalog', async (provider) => {
    if (provider === 'tmdb') {
      await tmdb.request('/configuration');
    } else if (provider === 'nartya') {
      await catalog.request('/anime/catalog', { page: 1 });
    } else throw new Error('Catalogue invalide.');
    return true;
  });

  // --- catalogue (API publique, clé personnelle) ---
  handle('catalog:list', (params) => (db.getSetting('catalogProvider', 'nartya') === 'tmdb' ? tmdb : catalog).list(params || {}));
  handle('catalog:search', (q) => db.getSetting('catalogProvider', 'nartya') === 'tmdb' ? tmdb.list({ search: q }) : catalog.search(q));
  handle('catalog:detail', async (slug) => {
    const detail = await providerFor(slug).detail(slug);
    return { ...detail, isFavorite: db.isFavorite(detail.id) };
  });
  handle('catalog:seasons', (slug) => providerFor(slug).seasons(slug));
  handle('catalog:episodes', async (slug, seasonId) => {
    const data = await providerFor(slug).episodes(slug, seasonId);
    return {
      ...data,
      episodes: data.episodes.map((e) => ({
        ...e,
        progress: db.getProgress(slug, seasonId, e.number),
        authorizedLangs: sourcesFor(getSources().sources, { slug, season: seasonId, episode: e.number }).map((s) => s.lang),
      })),
    };
  });

  // --- bibliothèque locale ---
  handle('library:favorites:list', () => db.listFavorites());
  handle('library:favorites:toggle', (item) => {
    if (!item || typeof item.id !== 'string') throw new Error('Élément invalide.');
    return { favorite: db.toggleFavorite({ id: item.id, title: item.title, poster: item.poster, kind: item.kind }) };
  });
  handle('library:history:list', () => db.listHistory());
  handle('library:history:clear', () => { db.clearHistory(); return true; });
  handle('library:progress:save', (p) => {
    if (!p || typeof p.itemId !== 'string' || typeof p.seasonId !== 'string') throw new Error('Progression invalide.');
    db.saveProgress({
      itemId: p.itemId, seasonId: p.seasonId, episode: Number(p.episode),
      title: String(p.title || p.itemId).slice(0, 200), poster: p.poster || null, lang: p.lang || null,
      position: Number(p.position) || 0, duration: Number(p.duration) || 0,
    });
    return true;
  });

  // --- lecture : uniquement des sources autorisées définies par l'utilisateur ---
  handle('sources:forEpisode', (slug, seasonId, episode) => {
    const list = sourcesFor(getSources().sources, { slug, season: seasonId, episode: Number(episode) });
    return list.map((s) => ({ lang: s.lang, label: s.label, url: s.url, type: s.type }));
  });

  // --- Discord ---
  handle('auth:discord:login', async () => {
    const clientId = db.getSetting('discordClientId', process.env.PROJECTEUR_DISCORD_CLIENT_ID || '');
    if (!clientId) throw new Error('Renseignez d’abord l’identifiant d’application Discord dans les réglages.');
    if (!secrets.available()) throw new Error('Chiffrement du système indisponible : connexion refusée.');
    if (discordLoginPending) throw new Error('Une connexion Discord est déjà en cours.');
    discordLoginPending = true;
    try {
      const auth = new DiscordAuth({ clientId, openExternal });
      const { profile, tokens } = await auth.login();
      secrets.set('discordTokens', JSON.stringify(tokens));
      db.setSetting('discordUser', profile);
      return profile;
    } finally {
      discordLoginPending = false;
    }
  });

  handle('auth:discord:logout', () => {
    secrets.delete('discordTokens');
    db.deleteSetting('discordUser');
    return true;
  });

  handle('app:openExternal', (url) => {
    const u = new URL(String(url));
    if (!ALLOWED_URL_PROTOCOLS.includes(u.protocol)) throw new Error('Lien refusé.');
    return openExternal(u.toString());
  });
}

module.exports = { registerIpc };

