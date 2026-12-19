'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TmdbCatalog, parseId } = require('../src/main/tmdb');

test('validates provider identifiers', () => {
  assert.deepEqual(parseId('tmdb-t-42'), { type: 'tv', id: '42' });
  assert.throws(() => parseId('../movie/1'));
});

test('movie and TV metadata use TMDB bearer authentication', async () => {
  const calls = [];
  const catalog = new TmdbCatalog({
    getToken: () => 'test-token',
    fetchImpl: async (url, opts) => {
      calls.push({ url, opts });
      return { ok: true, json: async () => ({
        results: [{ id: 12, title: 'Film', poster_path: '/poster.jpg' }],
        total_pages: 2, total_results: 21,
      }) };
    },
  });
  const result = await catalog.list({ search: 'Film', kind: 'movie' });
  assert.equal(result.items[0].slug, 'tmdb-m-12');
  assert.equal(result.items[0].poster, 'https://image.tmdb.org/t/p/w500/poster.jpg');
  assert.match(calls[0].url, /search\/movie/);
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer test-token');
  await catalog.list({ kind: 'tv' });
  assert.match(calls[1].url, /discover\/tv/);
});

test('requires a token before making requests', async () => {
  const catalog = new TmdbCatalog({ getToken: () => null, fetchImpl: () => { throw Error('unexpected'); } });
  await assert.rejects(catalog.list(), { code: 'no_key' });
});

test('maps film and season episodes without inventing video URLs', async () => {
  const catalog = new TmdbCatalog({ getToken: () => 'test', fetchImpl: async (url) => ({
    ok: true, json: async () => url.includes('/season/') ?
      { name: 'Saison 1', episodes: [{ episode_number: 1, name: 'Début' }] } :
      { id: 12, title: 'Film', seasons: [{ season_number: 1 }] },
  }) });
  assert.equal((await catalog.episodes('tmdb-m-12', 'film')).episodes[0].number, 1);
  assert.equal((await catalog.episodes('tmdb-t-12', 'saison1')).episodes[0].title, 'Début');
});
