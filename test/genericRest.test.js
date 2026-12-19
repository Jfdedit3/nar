'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { GenericRestProvider, validateConfig } = require('../src/main/providers/genericRest');

const raw = {
  name: 'Test films', kinds: ['film', 'serie'], baseUrl: 'https://api.test/v1',
  endpoints: { list: '/titles?q={search}&page={page}', detail: '/titles/{id}', seasons: '/titles/{id}/seasons', episodes: '/titles/{id}/seasons/{seasonId}/episodes' },
  map: { list: 'data', listMeta: 'meta',
    item: { id: 'id', title: 'title', poster: 'poster', kind: 'type', languages: 'languages' },
    seasons: 'data', season: { id: 'id', name: 'name' },
    episodes: 'data.episodes', episode: { number: 'number', title: 'title', languages: 'languages' } },
};

function provider(handler) {
  const calls = [];
  const p = new GenericRestProvider({
    config: validateConfig(raw).config, getKey: () => 'K123',
    fetchImpl: async (url, opts) => { calls.push({ url, opts }); return handler(url); },
    sleep: async () => {},
  });
  return { p, calls };
}

const ok = (body) => ({ ok: true, status: 200, json: async () => body });

test('valide la configuration et rejette le HTTP distant', () => {
  assert.ok(validateConfig(raw).config);
  const bad = validateConfig({ ...raw, baseUrl: 'http://api.test' });
  assert.ok(bad.errors.some((e) => /https/.test(e)));
  const traversal = validateConfig({ ...raw, endpoints: { ...raw.endpoints, list: '/../secret' } });
  assert.ok(traversal.errors.length > 0);
});

test('liste : envoie la clé, encode les paramètres et normalise les films', async () => {
  const { p, calls } = provider(async () => ok({ data: [{ id: 7, title: 'Mon film', poster: 'https://i/x.jpg', type: 'film', languages: ['vf', 'xx'] }], meta: { count: 1 } }));
  const out = await p.list({ search: 'a b&c' });
  assert.match(calls[0].url, /q=a%20b%26c/);
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer K123');
  assert.equal(out.items[0].id, 'f:7');
  assert.equal(out.items[0].kind, 'Film');
  assert.deepEqual(out.items[0].languages, ['vf']);
});

test('film sans saisons : une saison implicite pour le lire', async () => {
  const { p } = provider(async () => ok({ data: [] }));
  const seasons = await p.seasons('f:7');
  assert.deepEqual(seasons, [{ id: 'film', name: 'Film' }]);
});

test('erreur 401 remontée avec le code unauthorized', async () => {
  const { p } = provider(async () => ({ ok: false, status: 401, json: async () => ({}) }));
  await assert.rejects(p.list({}), (e) => e.code === 'unauthorized');
});
