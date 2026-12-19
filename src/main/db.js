'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA_VERSION = 1;

/** Base SQLite locale : préférences, favoris, historique et cache du catalogue. */
class Database {
  constructor(file) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  migrate() {
    const version = this.db.prepare('PRAGMA user_version').get().user_version;
    if (version >= SCHEMA_VERSION) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS favorites (
        item_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        poster TEXT,
        kind TEXT,
        added_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS history (
        item_id TEXT NOT NULL,
        season_id TEXT NOT NULL,
        episode INTEGER NOT NULL,
        title TEXT NOT NULL,
        poster TEXT,
        lang TEXT,
        position REAL NOT NULL DEFAULT 0,
        duration REAL NOT NULL DEFAULT 0,
        completed INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (item_id, season_id, episode)
      );
      CREATE INDEX IF NOT EXISTS idx_history_updated ON history(updated_at DESC);
      CREATE TABLE IF NOT EXISTS cache (
        key TEXT PRIMARY KEY,
        json TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
    `);
    this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }

  // --- préférences (kv) ---
  getSetting(key, fallback = null) {
    const row = this.db.prepare('SELECT value FROM kv WHERE key = ?').get(key);
    return row ? JSON.parse(row.value) : fallback;
  }

  setSetting(key, value) {
    this.db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, JSON.stringify(value));
  }

  deleteSetting(key) {
    this.db.prepare('DELETE FROM kv WHERE key = ?').run(key);
  }

  // --- favoris ---
  listFavorites() {
    return this.db.prepare('SELECT item_id AS id, title, poster, kind, added_at AS addedAt FROM favorites ORDER BY added_at DESC').all();
  }

  isFavorite(itemId) {
    return Boolean(this.db.prepare('SELECT 1 FROM favorites WHERE item_id = ?').get(itemId));
  }

  toggleFavorite(item, now = Date.now()) {
    if (this.isFavorite(item.id)) {
      this.db.prepare('DELETE FROM favorites WHERE item_id = ?').run(item.id);
      return false;
    }
    this.db.prepare('INSERT INTO favorites (item_id, title, poster, kind, added_at) VALUES (?, ?, ?, ?, ?)')
      .run(item.id, String(item.title || item.id), item.poster || null, item.kind || null, now);
    return true;
  }

  // --- historique et reprise de lecture ---
  saveProgress(p, now = Date.now()) {
    const completed = p.duration > 0 && p.position / p.duration >= 0.92 ? 1 : 0;
    this.db.prepare(`
      INSERT INTO history (item_id, season_id, episode, title, poster, lang, position, duration, completed, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(item_id, season_id, episode) DO UPDATE SET
        title = excluded.title, poster = excluded.poster, lang = excluded.lang,
        position = excluded.position, duration = excluded.duration,
        completed = excluded.completed, updated_at = excluded.updated_at
    `).run(p.itemId, p.seasonId, p.episode, p.title, p.poster || null, p.lang || null,
      Math.max(0, p.position), Math.max(0, p.duration), completed, now);
  }

  getProgress(itemId, seasonId, episode) {
    const r = this.db.prepare(`SELECT position, duration, completed, lang FROM history
      WHERE item_id = ? AND season_id = ? AND episode = ?`).get(itemId, seasonId, episode);
    return r ? { position: r.position, duration: r.duration, completed: Boolean(r.completed), lang: r.lang } : null;
  }

  listHistory(limit = 100) {
    return this.db.prepare(`SELECT item_id AS itemId, season_id AS seasonId, episode, title, poster, lang,
      position, duration, completed, updated_at AS updatedAt FROM history ORDER BY updated_at DESC LIMIT ?`).all(limit)
      .map((r) => ({ ...r, completed: Boolean(r.completed) }));
  }

  clearHistory() {
    this.db.prepare('DELETE FROM history').run();
  }

  // --- cache de réponses API (TTL) ---
  cacheGet(key, now = Date.now()) {
    const r = this.db.prepare('SELECT json, expires_at FROM cache WHERE key = ?').get(key);
    if (!r || r.expires_at <= now) return null;
    return JSON.parse(r.json);
  }

  cacheSet(key, value, ttlMs, now = Date.now()) {
    this.db.prepare('INSERT INTO cache (key, json, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, expires_at = excluded.expires_at')
      .run(key, JSON.stringify(value), now + ttlMs);
    this.db.prepare('DELETE FROM cache WHERE expires_at <= ?').run(now);
  }

  close() {
    this.db.close();
  }
}

module.exports = { Database, SCHEMA_VERSION };
