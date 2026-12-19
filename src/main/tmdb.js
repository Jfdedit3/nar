'use strict';

const { CatalogError } = require('./catalog');

const BASE = 'https://api.themoviedb.org/3';
const IMAGE = 'https://image.tmdb.org/t/p';
const ID = /^tmdb-([mt])-([1-9]\d{0,9})$/;

function parseId(value) {
  const match = ID.exec(String(value));
  if (!match) throw new CatalogError('invalid_param', 'Identifiant TMDB invalide.');
  return { type: match[1] === 'm' ? 'movie' : 'tv', id: match[2] };
}

function image(path, size) {
  return typeof path === 'string' && /^\/[a-zA-Z0-9._-]+$/.test(path) ? `${IMAGE}/${size}${path}` : null;
}

function card(item, type) {
  const slug = `tmdb-${type === 'movie' ? 'm' : 't'}-${item.id}`;
  return {
    id: slug, slug, title: item.title || item.name || '',
    poster: image(item.poster_path, 'w500'), kind: type === 'movie' ? 'Film' : 'Série',
    genres: (item.genres || []).map((g) => g.name),
    episodeCount: item.number_of_episodes ?? null, languages: [],
  };
}

/** Optional TMDB metadata provider. Does not provide playable streams. */
class TmdbCatalog {
  constructor({ getToken, fetchImpl = globalThis.fetch, cache }) {
    this.getToken = getToken;
    this.fetch = fetchImpl;
    this.cache = cache;
  }

  async request(path, params = {}) {
    const token = this.getToken();
    if (!token) throw new CatalogError('no_key', 'Ajoutez votre jeton TMDB dans les réglages.');
    const url = new URL(BASE + path);
    url.searchParams.set('language', 'fr-FR');
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    const key = 'tmdb:' + url.toString();
    const cached = this.cache?.get(key);
    if (cached != null) return cached;
    const res = await this.fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new CatalogError('tmdb_error', `TMDB a répondu ${res.status}.`, res.status);
    const data = await res.json();
    this.cache?.set(key, data, 10 * 60_000);
    return data;
  }

  async list({ search = '', page = 1, kind = 'movie' } = {}) {
    const type = kind === 'tv' ? 'tv' : 'movie';
    const term = String(search).trim().slice(0, 100);
    const p = Math.min(500, Math.max(1, Math.floor(Number(page) || 1)));
    const data = await this.request(term ? `/search/${type}` : `/discover/${type}`, {
      page: p, include_adult: false, ...(term ? { query: term } : {}),
    });
    return { items: (data.results || []).map((x) => card(x, type)), page: p, count: data.total_results ?? null, totalPages: data.total_pages ?? null };
  }

  async detail(slug) {
    const { type, id } = parseId(slug);
    const d = await this.request(`/${type}/${id}`);
    const date = d.release_date || d.first_air_date || '';
    return {
      ...card(d, type), titleNative: d.original_title || d.original_name || null,
      synopsis: d.overview || null, banner: image(d.backdrop_path, 'w1280'),
      score: d.vote_average || null, year: date.slice(0, 4) || null, status: d.status || null,
      seasons: type === 'movie' ? [{ id: 'film', name: 'Film' }] :
        (d.seasons || []).filter((s) => s.season_number >= 0).map((s) => ({
          id: 'saison' + s.season_number, name: s.name || 'Saison ' + s.season_number,
        })),
    };
  }

  async seasons(slug) { return (await this.detail(slug)).seasons; }

  async episodes(slug, season) {
    const { type, id } = parseId(slug);
    if (type === 'movie' && season === 'film') {
      const d = await this.detail(slug);
      return { seasonName: 'Film', episodes: [{ number: 1, title: d.title, description: d.synopsis, image: d.poster, languages: [] }] };
    }
    const match = /^saison(\d{1,3})$/.exec(String(season));
    if (type !== 'tv' || !match) throw new CatalogError('invalid_param', 'Saison invalide.');
    const d = await this.request(`/tv/${id}/season/${match[1]}`);
    return { seasonName: d.name || season, episodes: (d.episodes || []).map((e) => ({
      number: e.episode_number, title: e.name || `Épisode ${e.episode_number}`,
      description: e.overview || null, image: image(e.still_path, 'w500'),
      airDate: e.air_date || null, length: e.runtime || null, languages: [],
    })) };
  }
}

module.exports = { TmdbCatalog, parseId, card };
