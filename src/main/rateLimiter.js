'use strict';

/**
 * Limiteur à fenêtre glissante. `acquire()` attend que une place soit libre
 * plutôt que d'échouer, pour ne jamais dépasser le plafond de l'API.
 */
class SlidingWindowLimiter {
  constructor({ limit, windowMs = 60_000, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('limit must be a positive integer');
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.sleep = sleep;
    this.hits = [];
  }

  prune(t) {
    while (this.hits.length && t - this.hits[0] >= this.windowMs) this.hits.shift();
  }

  /** Nombre de requêtes encore disponibles dans la fenêtre courante. */
  remaining() {
    this.prune(this.now());
    return Math.max(0, this.limit - this.hits.length);
  }

  async acquire() {
    for (;;) {
      const t = this.now();
      this.prune(t);
      if (this.hits.length < this.limit) {
        this.hits.push(t);
        return;
      }
      const waitMs = this.windowMs - (t - this.hits[0]);
      await this.sleep(Math.max(waitMs, 10));
    }
  }
}

module.exports = { SlidingWindowLimiter };
