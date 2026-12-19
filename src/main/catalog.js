'use strict';

const { SlidingWindowLimiter } = require('./rateLimiter');

const DEFAULT_BASE_URL = 'https://anime.nartya.app/v1';
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,120}$/;
const SEASON_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;

const TTL = {
  list: 10 * 60_000,
  detail: 30 * 60_000,
  seasons: 60 * 60_000,
  episodes: 30 * 60_000,
};

class CatalogError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'CatalogError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Client de l'API publique documentée (clé d'API personnelle, lecture seule).
 * Respecte les plafonds documentés : 60 requêtes/min pour toutes les routes,
 * et 20/min de plus pour la recherche. Ne contacte jamais les routes de lecture
 * vidéo (/sources/recipe, /streams), réservées à l'application officielle.
 */
class CatalogClient {
  constructor({ baseUrl = DEFAULT_BASE_URL, getApiKey, cache, fetchImpl = globalThis.fetch,
    now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.getApiKey = getApiKey;
    this.cache = cache; // { get(key), set(key, value, ttl) }
    this.fetch = fetchImpl;
    this.now = now;
    this.sleep = sleep;
    this.limiterAll = new SlidingWindowLimiter({ limit: 60, now, sleep });
    this.limiterSearch = new SlidingWindowLimiter({ limit: 20, now, sleep });
  }

  async request(pathname, params = {}, { ttl = 0, search = false } = {}) {
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '' && v !== false) query.set(k, String(v));
    }
    const qs = query.toString();
    const url = `${this.baseUrl}${pathname}${qs ? `?${qs}` : ''}`;
    const cacheKey = url;

    if (ttl > 0 && this.cache) {
      const hit = this.cache.get(cacheKey);
      if (hit !== null && hit !== undefined) return hit;
    }

    const apiKey = this.getApiKey();
    if (!apiKey) throw new CatalogError('no_key', 'Aucune clé d’API configurée.');

    let attempt = 0;
    for (;;) {
      await this.limiterAll.acquire();
      if (search) await this.limiterSearch.acquire();

      const res = await this.fetch(url, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      });

      if (res.status === 429 && attempt === 0) {
        attempt += 1;
        const reset = Number(res.headers.get('RateLimit-Reset')) || 30;
        await this.sleep(Math.min(reset, 60) * 1000);
        continue;
      }
      if (!res.ok) {
        let message = `Erreur API (${res.status})`;
        let code = 'api_error';
        try {
          const body = await res.json();
          if (body && body.error) {
            code = body.error.code || code;
            message = body.error.message || message;
          }
        } catch { /* corps non JSON : on garde le message générique */ }
        throw new CatalogError(code, message, res.status);
      }

      const json = await res.json();
      const data = json.data;
      if (ttl > 0 && this.cache) this.cache.set(cacheKey, { data, meta: json.meta || null }, ttl);
      return { data, meta: json.meta || null };
    }
  }

  /** Liste filtrée : recherche texte, langue, page. */
  async list({ search = '', lang = '', verified = false, page = 1 } = {}) {
    const term = String(search).slice(0, 100);
    const safeLang = ['vf', 'vostfr', 'va'].includes(lang) ? lang : '';
    const { data, meta } = await this.request('/anime/catalog', {
      search: term || undefined,
      lang: safeLang || undefined,
      verified: verified ? 1 : undefined,
      page: Math.max(1, Number(page) || 1),
    }, { ttl: TTL.list, search: Boolean(term) });
    return { items: (data || []).map(normalizeCard), page: meta?.page ?? page, count: meta?.count ?? null };
  }

  async search(q, limit = 20) {
    const term = String(q || '').trim().slice(0, 100);
    if (!term) return { items: [], count: 0 };
    const { data, meta } = await this.request('/anime/search', {
      q: term, limit: Math.min(Math.max(1, Number(limit) || 20), 50),
    }, { ttl: TTL.list, search: true });
    return { items: (data || []).map(normalizeCard), count: meta?.count ?? (data || []).length };
  }

  async detail(slug) {
    assertSlug(slug);
    const { data } = await this.request(`/anime/${slug}`, {}, { ttl: TTL.detail });
    return normalizeDetail(data);
  }

  async seasons(slug) {
    assertSlug(slug);
    const { data } = await this.request(`/anime/${slug}/seasons`, {}, { ttl: TTL.seasons });
    return (data || []).map((s) => ({ id: s.id, name: s.name }));
  }

  /**
   * Épisodes d'une saison. Les identifiants opaques des lecteurs sont volontairement
   * écartés : seule la liste des langues disponibles est exposée.
   */
  async episodes(slug, seasonId) {
    assertSlug(slug);
    if (!SEASON_RE.test(String(seasonId || ''))) throw new CatalogError('invalid_param', 'Saison invalide.');
    const { data } = await this.request(`/anime/${slug}/seasons/${seasonId}/episodes`, {}, { ttl: TTL.episodes });
    return {
      seasonName: data?.seasonName || seasonId,
      seasonDescription: data?.seasonDescription || null,
      totalEpisodes: data?.totalEpisodes ?? null,
      episodes: (data?.episodes || []).map((e) => ({
        number: e.number ?? e.episode,
        title: e.title || `Épisode ${e.number ?? e.episode}`,
        description: e.description || null,
        image: e.thumbnail || e.image || null,
        airDate: e.airDate || null,
        length: e.length ?? null,
        rating: e.rating ?? null,
        languages: Object.keys(e.lecteurs || {}).filter((l) => ['vf', 'vostfr', 'va'].includes(l)),
      })),
    };
  }
}

function assertSlug(slug) {
  if (!SLUG_RE.test(String(slug || ''))) throw new CatalogError('invalid_param', 'Identifiant invalide.');
}

function normalizeCard(c) {
  return {
    id: c.slug,
    slug: c.slug,
    title: c.title,
    poster: c.image || null,
    kind: c.type || null,
    genres: c.genres || [],
    episodeCount: c.episodeCount ?? null,
    languages: c.languages || [],
    anilistId: c.anilistId ?? null,
  };
}

function normalizeDetail(d) {
  const anime = d?.anime || {};
  const al = d?.anilist || {};
  const images = d?.images || {};
  return {
    id: anime.slug,
    slug: anime.slug,
    title: anime.title || al.title || anime.slug,
    titleNative: al.titleNative || null,
    synopsis: anime.synopsis || al.description || null,
    poster: images.poster || anime.image || al.cover || null,
    banner: images.banner || al.banner || null,
    status: anime.status || null,
    kind: al.format || anime.type || null,
    score: al.score ?? null,
    year: al.year ?? null,
    genres: al.genres || [],
    episodeCount: al.episodes ?? null,
    seasons: (d?.seasons || []).map((s) => ({ id: s.id, name: s.name })),
  };
}

module.exports = { CatalogClient, CatalogError, normalizeCard, normalizeDetail, DEFAULT_BASE_URL };
