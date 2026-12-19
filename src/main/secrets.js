'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Stockage des secrets (clé d'API, jetons Discord) chiffrés par le système
 * (DPAPI sous Windows via Electron safeStorage). Refuse d'écrire en clair.
 * `safeStorage` est injecté pour pouvoir tester sans Electron.
 */
class SecretStore {
  constructor({ file, safeStorage }) {
    this.file = file;
    this.safeStorage = safeStorage;
  }

  available() {
    return Boolean(this.safeStorage && this.safeStorage.isEncryptionAvailable());
  }

  read() {
    if (!fs.existsSync(this.file)) return {};
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return {};
    }
  }

  write(map) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(map), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  set(name, value) {
    if (!this.available()) throw new Error('Chiffrement du système indisponible : impossible de stocker le secret.');
    const map = this.read();
    map[name] = this.safeStorage.encryptString(String(value)).toString('base64');
    this.write(map);
  }

  get(name) {
    const map = this.read();
    if (!map[name]) return null;
    if (!this.available()) return null;
    return this.safeStorage.decryptString(Buffer.from(map[name], 'base64'));
  }

  has(name) {
    return Boolean(this.read()[name]);
  }

  delete(name) {
    const map = this.read();
    delete map[name];
    this.write(map);
  }
}

module.exports = { SecretStore };
