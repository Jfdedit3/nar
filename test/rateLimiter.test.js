'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { SlidingWindowLimiter } = require('../src/main/rateLimiter');

test('laisse passer jusqu’au plafond puis attend la fin de la fenêtre', async () => {
  let t = 0;
  const sleeps = [];
  const lim = new SlidingWindowLimiter({
    limit: 3, windowMs: 1000, now: () => t,
    sleep: async (ms) => { sleeps.push(ms); t += ms; },
  });
  await lim.acquire(); await lim.acquire(); await lim.acquire();
  assert.equal(lim.remaining(), 0);
  assert.deepEqual(sleeps, []);
  await lim.acquire(); // 4e requête : doit attendre 1000 ms
  assert.deepEqual(sleeps, [1000]);
});

test('une requête expire après la fenêtre glissante', () => {
  let t = 0;
  const lim = new SlidingWindowLimiter({ limit: 2, windowMs: 60_000, now: () => t, sleep: async () => {} });
  lim.hits.push(0, 30_000);
  assert.equal(lim.remaining(), 0);
  t = 60_000;
  assert.equal(lim.remaining(), 1);
});

test('refuse une limite invalide', () => {
  assert.throws(() => new SlidingWindowLimiter({ limit: 0 }));
});
