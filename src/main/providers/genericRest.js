'use strict';

const fs = require('node:fs');
const { SlidingWindowLimiter } = require('../rateLimiter');

/**
 * Connecteur films et séries CONFIGURABLE. Il s'adapte à une API REST autorisée que tu
 * fournis : URL, en-tête d'authentification, chemins des routes et correspondance des champs.
 * Aucune API n'est livrée par défaut. Fichier : `provider.json` dans les données utilisateur.
 *
 * {
 *   "name": "Mon API films",
 *   "kinds": ["film", "serie"],
 *   "baseUrl": "https://api.exemple.com/v1",
 *   "auth": { "header": "Authorization", "prefix": "Bearer " },
 *   "rateLimitPerMinute": 60,
 *   "endpoints": {
 *     "list": "/titles?q={search}&page={page}&lang={lang}",
 *     "detail": "/titles/{id}",
 *     "seasons": "/titles/{id}/seasons",
 *     "episodes": "/titles/{id}/seasons/{seasonId}/episodes"
 *   },
 *   "map": {
 *     "list": "data", "listMeta": "meta",
 *     "item": { "id": "id", "title": "title", "poster": "poster", "kind": "type", "genres": "genres",
 *               "synopsis": "synopsis", "score": "rating", "year": "year", "languages": "languages" },
 *     "seasons": "data", "season": { "id": "id", "name": "name" },
 *     "episodes": "data.episodes", "episode": { "number": "number", "title": "title",
 *               "description": "description", "image": "image", "languages": "languages" }
 *   }
 * }
 *
 * Champs de `map` : chemins pointés (« data.items »). Les modèles {search} {page} {lang} {id}
 * {seasonId} sont remplis avec encodeURIComponent.
 */

const LANGS = ['vf', 'vostfr', 'va'];
const KINDS = ['film', 'serie'];

function getPath(obj, dotted) {
  if (!dotted) return obj;
  return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function validateConfig(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return { errors: ['Fichier vide ou non JSON.'] };
  let base;
  try { base = new URL(String(raw.baseUrl || '')); } catch { errors.push('baseUrl invalide.'); }
  if (base && base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname))) {
    errors.push('baseUrl doit être en https (http seulement pour localhost).');
  }
  for (const k of ['list', 'detail', 'seasons', 'episodes']) {
    const p = raw.endpoints?.[k];
    if (typeof p !== 'string' || !p.startsWith('/') || p.includes('..') || p.includes('//')) {
      errors.push(`endpoints.${k} doit commencer par « / » sans « .. ».`);
    }
  }
  for (const k of ['item', 'season', 'episode']) {
    if (!raw.map?.[k] || typeof raw.map[k] !== 'object') errors.push(`map.${k} manquant.`);
  }
  if (raw.kinds && (!Array.isArray(raw.kinds) || raw.kinds.some((k) => !KINDS.includes(k)))) {
    errors.push('kinds doit valoir ["film"], ["serie"] ou les deux.');
  }
  if (errors.length) return { errors };
  return {
    errors: [],
    config: {
      name: String(raw.name || 'Connecteur').slice(0, 60),
      kinds: raw.kinds?.length ? raw.kinds : KINDS,
      baseUrl: base.toString().replace(/\/+$/, ''),
      auth: { header: raw.auth?.header || 'Authorization', prefix: raw.auth?.prefix ?? 'Bearer ' },
      rateLimitPerMinute: Math.min(Math.max(Number(raw.rateLimitPerMinute) || 60, 1), 600),
      endpoints: raw.endpoints,
      map: raw.map,
    },
  };
}

function loadProviderConfig(file) {
  if (!file || !fs.existsSync(file)) return { config: null, errors: [] };
  try {
    return validateConfig(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (err) {
    return { config: null, errors: [`provider.json illisible : ${err.message}`] };
  }
}

class GenericRestProvider {
  constructor({ config, getKey, fetchImpl = globalThis.fetch, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), cache }) {
    this.config = config;
    this.name = config.name;
    this.kinds = config.kinds;
    this.getKey = getKey;
    this.fetch = fetchImpl;
    this.sleep = sleep;
    this.cache = cache;
    this.limiter = new SlidingWindowLimiter({ limit: config.rateLimitPerMinute, now, sleep });
  }

  url(template, vars) {
    const path = template.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(vars[k] ?? ''));
    return `${this.config.baseUrl}${path}`;
  }

  async request(url) {
    if (this.cache) {
      const hit = this.cache.get(url);
      if (hit != null) return hit;
    }
    const headers = { Accept: 'application/json' };
    const key = this.getKey();
    if (key) headers[this.config.auth.header] = `${this.config.auth.prefix}${key}`;
    await this.limiter.acquire();
    const res = await this.fetch(url, { headers });
    if (!res.ok) {
      const err = new Error(`Connecteur : erreur ${res.status}.`);
      err.code = res.status === 401 || res.status === 403 ? 'unauthorized' : 'api_error';
      err.status = res.status;
      throw err;
    }
    const json = await res.json();
    if (this.cache) this.cache.set(url, json, 10 * 60_000);
    return json;
  }

  normalizeItem(raw) {
    const m = this.config.map.item;
    const kind = String(getPath(raw, m.kind) || '').toLowerCase();
    return {
      id: `f:${getPath(raw, m.id)}`,
      slug: `f:${getPath(raw, m.id)}`,
      title: getPath(raw, m.title) || 'Sans titre',
      titleNative: null,
      poster: getPath(raw, m.poster) || null,
      kind: kind.includes('serie') || kind.includes('série') || kind === 'tv' ? 'Série' : kind.includes('film') || kind === 'movie' ? 'Film' : (kind || null),
      genres: getPath(raw, m.genres) || [],
      synopsis: getPath(raw, m.synopsis) || null,
      score: getPath(raw, m.score) ?? null,
      year: getPath(raw, m.year) ?? null,
      episodeCount: getPath(raw, m.episodeCount) ?? null,
      languages: (getPath(raw, m.languages) || []).filter((l) => LANGS.includes(l)),
      catalog: 'films',
    };
  }

  async list({ search = '', lang = '', page = 1 } = {}) {
    const json = await this.request(this.url(this.config.endpoints.list, {
      search: String(search).slice(0, 100), lang, page,
    }));
    const items = getPath(json, this.config.map.list) || [];
    return {
      items: items.map((r) => this.normalizeItem(r)),
      page,
      count: getPath(json, this.config.map.listMeta + '.count') ?? null,
    };
  }

  async detail(id) {
    const json = await this.request(this.url(this.config.endpoints.detail, { id: stripPrefix(id) }));
    const raw = getPath(json, 'data') ?? json;
    const item = this.normalizeItem(raw);
    return { ...item, seasons: await this.seasons(id) };
  }

  async seasons(id) {
    const json = await this.request(this.url(this.config.endpoints.seasons, { id: stripPrefix(id) }));
    const list = getPath(json, this.config.map.seasons) || [];
    const m = this.config.map.season;
    const seasons = list.map((s) => ({ id: String(getPath(s, m.id)), name: getPath(s, m.name) || String(getPath(s, m.id)) }));
    // Un film sans saisons : une saison implicite pour pouvoir le lire comme les épisodes.
    return seasons.length ? seasons : [{ id: 'film', name: 'Film' }];
  }

  async episodes(id, seasonId) {
    const json = await this.request(this.url(this.config.endpoints.episodes, { id: stripPrefix(id), seasonId }));
    const list = getPath(json, this.config.map.episodes) || [];
    const m = this.config.map.episode;
    return {
      seasonName: seasonId,
      seasonDescription: null,
      totalEpisodes: list.length,
      episodes: list.map((e, i) => ({
        number: Number(getPath(e, m.number)) || i + 1,
        title: getPath(e, m.title) || `Épisode ${i + 1}`,
        description: getPath(e, m.description) || null,
        image: getPath(e, m.image) || null,
        airDate: null,
        length: null,
        rating: null,
        languages: (getPath(e, m.languages) || []).filter((l) => LANGS.includes(l)),
      })),
    };
  }
}

function stripPrefix(id) {
  return String(id).replace(/^f:/, '');
}

module.exports = { GenericRestProvider, loadProviderConfig, validateConfig, getPath };
