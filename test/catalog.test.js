'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CatalogClient, CatalogError, normalizeDetail } = require('../src/main/catalog');

function jsonResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => headers[k] ?? null },
    json: async () => body,
  };
}

function memoryCache() {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, v), size: () => m.size };
}

function makeClient(handler, overrides = {}) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return handler(url, opts);
  };
  let t = 0;
  const client = new CatalogClient({
    baseUrl: 'https://api.test/v1',
    getApiKey: () => 'nk_testkey123',
    cache: memoryCache(),
    fetchImpl,
    now: () => t,
    sleep: async (ms) => { t += ms; },
    ...overrides,
  });
  return { client, calls };
}

test('envoie la clé dans Authorization et ne touche jamais aux routes vidéo', async () => {
  const { client, calls } = makeClient(async () => jsonResponse(200, { data: [], meta: { count: 0 } }));
  await client.search('naruto');
  await client.list({ search: 'x', lang: 'vf' });
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer nk_testkey123');
  for (const c of calls) {
    assert.ok(!/\/sources\/|\/streams\//.test(c.url), `route vidéo interdite appelée : ${c.url}`);
  }
});

test('sans clé : erreur explicite, aucun appel réseau', async () => {
  const { client, calls } = makeClient(async () => jsonResponse(200, { data: [] }), { getApiKey: () => null });
  await assert.rejects(client.list(), (e) => e instanceof CatalogError && e.code === 'no_key');
  assert.equal(calls.length, 0);
});

test('le cache évite un second appel pendant la durée de vie', async () => {
  const { client, calls } = makeClient(async () => jsonResponse(200, { data: [{ slug: 'a', title: 'A' }], meta: { page: 1 } }));
  await client.list({ page: 1 });
  await client.list({ page: 1 });
  assert.equal(calls.length, 1);
});

test('429 : attend RateLimit-Reset puis réessaie une fois', async () => {
  let n = 0;
  let slept = 0;
  const { client } = makeClient(async () => {
    n += 1;
    return n === 1
      ? jsonResponse(429, { error: { code: 'rate_limited', message: 'Trop' } }, { 'RateLimit-Reset': '7' })
      : jsonResponse(200, { data: [], meta: {} });
  }, { sleep: async (ms) => { slept = ms; } });
  await client.list({ page: 1 });
  assert.equal(n, 2);
  assert.equal(slept, 7000);
});

test('erreurs API converties en CatalogError avec le code serveur', async () => {
  const { client } = makeClient(async () => jsonResponse(403, { error: { code: 'forbidden', message: 'Interdit' } }));
  await assert.rejects(client.seasons('naruto'), (e) => e.code === 'forbidden' && e.status === 403);
});

test('identifiants invalides rejetés avant tout appel (anti-injection de chemin)', async () => {
  const { client, calls } = makeClient(async () => jsonResponse(200, { data: {} }));
  await assert.rejects(client.detail('../sources/recipe'), (e) => e.code === 'invalid_param');
  await assert.rejects(client.episodes('naruto', '../../x'), (e) => e.code === 'invalid_param');
  assert.equal(calls.length, 0);
});

test('les épisodes n’exposent que les langues, jamais les identifiants de lecteur', async () => {
  const { client } = makeClient(async () => jsonResponse(200, {
    data: {
      seasonName: 'Saison 1',
      episodes: [{ episode: 1, number: 1, title: 'Début', lecteurs: {
        vostfr: { eps2: { id: 'SECRET-ID', key: 's1', label: 'Source A' } },
        vf: { eps2: { id: 'SECRET-ID-2', key: 's1', label: 'Source A' } },
      } }],
    },
  }));
  const out = await client.episodes('naruto', 'saison1');
  assert.deepEqual(out.episodes[0].languages.sort(), ['vf', 'vostfr']);
  assert.equal(JSON.stringify(out).includes('SECRET-ID'), false);
});

test('normalisation d’une fiche', () => {
  const d = normalizeDetail({
    anime: { slug: 'gachiakuta', title: 'Gachiakuta', synopsis: 'Texte', status: 'En cours' },
    anilist: { score: 8.2, year: 2025, genres: ['Action'], episodes: 24, format: 'TV' },
    images: { poster: 'https://img.test/p.jpg' },
    seasons: [{ id: 'saison1', name: 'Saison 1' }],
  });
  assert.equal(d.id, 'gachiakuta');
  assert.equal(d.poster, 'https://img.test/p.jpg');
  assert.equal(d.score, 8.2);
  assert.equal(d.seasons[0].id, 'saison1');
});
