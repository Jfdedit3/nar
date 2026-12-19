'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Database } = require('../src/main/db');

test('favoris : bascule ajout / retrait', () => {
  const db = new Database(':memory:');
  assert.equal(db.toggleFavorite({ id: 'x', title: 'X' }), true);
  assert.equal(db.isFavorite('x'), true);
  assert.equal(db.toggleFavorite({ id: 'x', title: 'X' }), false);
  assert.equal(db.isFavorite('x'), false);
  db.close();
});

test('reprise : progression enregistrée, marquée terminée au-delà de 92 %', () => {
  const db = new Database(':memory:');
  db.saveProgress({ itemId: 'x', seasonId: 'saison1', episode: 3, title: 'X · E3', position: 300, duration: 1200 });
  let p = db.getProgress('x', 'saison1', 3);
  assert.equal(p.position, 300);
  assert.equal(p.completed, false);
  db.saveProgress({ itemId: 'x', seasonId: 'saison1', episode: 3, title: 'X · E3', position: 1150, duration: 1200 });
  p = db.getProgress('x', 'saison1', 3);
  assert.equal(p.completed, true);
  db.close();
});

test('historique : tri par date décroissante et effacement', () => {
  const db = new Database(':memory:');
  db.saveProgress({ itemId: 'a', seasonId: 's', episode: 1, title: 'A', position: 1, duration: 10 }, 1000);
  db.saveProgress({ itemId: 'b', seasonId: 's', episode: 1, title: 'B', position: 1, duration: 10 }, 2000);
  assert.deepEqual(db.listHistory().map((h) => h.itemId), ['b', 'a']);
  db.clearHistory();
  assert.equal(db.listHistory().length, 0);
  db.close();
});

test('requêtes paramétrées : un titre malveillant reste une donnée', () => {
  const db = new Database(':memory:');
  const evil = "'); DROP TABLE favorites; --";
  db.toggleFavorite({ id: 'x', title: evil });
  assert.equal(db.listFavorites()[0].title, evil);
  db.close();
});

test('cache : expire après le TTL', () => {
  const db = new Database(':memory:');
  db.cacheSet('k', { v: 1 }, 1000, 0);
  assert.deepEqual(db.cacheGet('k', 500), { v: 1 });
  assert.equal(db.cacheGet('k', 1500), null);
  db.close();
});

test('réglages : lecture, écriture, suppression', () => {
  const db = new Database(':memory:');
  assert.equal(db.getSetting('a', 'def'), 'def');
  db.setSetting('a', { n: 2 });
  assert.deepEqual(db.getSetting('a'), { n: 2 });
  db.deleteSetting('a');
  assert.equal(db.getSetting('a'), null);
  db.close();
});
