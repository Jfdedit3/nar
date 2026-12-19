'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { DiscordAuth } = require('../src/main/discord');

test('URL d’autorisation : PKCE S256, état et portée identify', () => {
  const d = new DiscordAuth({ clientId: '123456789', port: 53682, openExternal: () => {} });
  const url = new URL(d.buildAuthUrl({ state: 'st', challenge: 'ch' }));
  assert.equal(url.origin + url.pathname, 'https://discord.com/oauth2/authorize');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://127.0.0.1:53682/callback');
  assert.equal(url.searchParams.get('scope'), 'identify');
  assert.equal(url.searchParams.get('state'), 'st');
});

test('reçoit le code sur le callback loopback quand l’état correspond', async () => {
  const port = 41000 + Math.floor(Math.random() * 5000);
  const d = new DiscordAuth({ clientId: '1', port, openExternal: () => {}, timeoutMs: 5000 });
  const p = d.waitForCode({ state: 'ok' }, () => {
    http.get(`http://127.0.0.1:${port}/callback?code=CODE123&state=ok`, (res) => res.resume());
  });
  assert.equal(await p, 'CODE123');
});

test('rejette un état OAuth falsifié', async () => {
  const port = 41000 + Math.floor(Math.random() * 5000);
  const d = new DiscordAuth({ clientId: '1', port, openExternal: () => {}, timeoutMs: 5000 });
  const p = d.waitForCode({ state: 'attendu' }, () => {
    http.get(`http://127.0.0.1:${port}/callback?code=X&state=autre`, (res) => res.resume());
  });
  await assert.rejects(p, /État OAuth invalide/);
});
