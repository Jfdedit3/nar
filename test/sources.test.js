'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSources, sourcesFor } = require('../src/main/sources');

test('accepte une source https HLS valide et détecte le type', () => {
  const { sources, warnings } = parseSources({ sources: [
    { slug: 'serie-x', season: 'saison1', episode: 1, lang: 'vf', label: 'Mon serveur', url: 'https://media.example.com/a/index.m3u8' },
    { slug: 'serie-x', season: 'saison1', episode: 1, lang: 'vostfr', url: 'https://media.example.com/a/ep1.mp4' },
  ] });
  assert.equal(warnings.length, 0);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].type, 'hls');
  assert.equal(sources[1].type, 'native');
  assert.equal(sources[1].label, 'VOSTFR');
});

test('rejette les protocoles dangereux et les entrées mal formées', () => {
  const { sources, warnings } = parseSources({ sources: [
    { slug: 'x', season: 'saison1', episode: 1, lang: 'vf', url: 'file:///C:/secret.mp4' },
    { slug: 'BAD SLUG', season: 'saison1', episode: 1, lang: 'vf', url: 'https://a.test/x.mp4' },
    { slug: 'x', season: 'saison1', episode: 1, lang: 'fr', url: 'https://a.test/x.mp4' },
    { slug: 'x', season: 'saison1', episode: 'un', lang: 'vf', url: 'https://a.test/x.mp4' },
    { slug: 'x', season: 'saison1', episode: 1, lang: 'vf', url: 'javascript:alert(1)' },
  ] });
  assert.equal(sources.length, 0);
  assert.equal(warnings.length, 5);
});

test('ne renvoie que les sources de l’épisode demandé', () => {
  const { sources } = parseSources({ sources: [
    { slug: 'x', season: 'saison1', episode: 1, lang: 'vf', url: 'https://a.test/1.mp4' },
    { slug: 'x', season: 'saison1', episode: 2, lang: 'vf', url: 'https://a.test/2.mp4' },
  ] });
  const found = sourcesFor(sources, { slug: 'x', season: 'saison1', episode: 2 });
  assert.equal(found.length, 1);
  assert.match(found[0].url, /2\.mp4/);
});

test('fichier absent ou JSON cassé : liste vide sans planter', () => {
  const { loadSources } = require('../src/main/sources');
  assert.deepEqual(loadSources('/chemin/inexistant.json').sources, []);
});
