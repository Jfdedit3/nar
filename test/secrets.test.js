'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SecretStore } = require('../src/main/secrets');

// Faux safeStorage réversible (simule DPAPI pour le test).
const fakeSafeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(`enc:${Buffer.from(s).toString('base64')}`),
  decryptString: (b) => Buffer.from(b.toString().replace(/^enc:/, ''), 'base64').toString(),
};

test('le secret n’apparaît jamais en clair sur le disque', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pj-'));
  const file = path.join(dir, 'secrets.json');
  const store = new SecretStore({ file, safeStorage: fakeSafeStorage });
  store.set('apiKey', 'nk_super_secret_value_123');
  assert.equal(fs.readFileSync(file, 'utf8').includes('nk_super_secret_value_123'), false);
  assert.equal(store.get('apiKey'), 'nk_super_secret_value_123');
  store.delete('apiKey');
  assert.equal(store.has('apiKey'), false);
});

test('refuse d’écrire sans chiffrement système', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pj-'));
  const store = new SecretStore({
    file: path.join(dir, 's.json'),
    safeStorage: { isEncryptionAvailable: () => false },
  });
  assert.throws(() => store.set('apiKey', 'nk_x'), /Chiffrement/);
  assert.equal(store.get('apiKey'), null);
});
