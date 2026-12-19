'use strict';

const crypto = require('node:crypto');
const http = require('node:http');

const AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const TOKEN_URL = 'https://discord.com/api/oauth2/token';
const ME_URL = 'https://discord.com/api/users/@me';

/**
 * Connexion Discord OAuth2 pour une application de bureau : flux
 * « authorization code + PKCE » sans secret client. Le retour se fait sur
 * http://127.0.0.1:<port>/callback, à déclarer dans le portail développeur Discord.
 */
class DiscordAuth {
  constructor({ clientId, port = 53682, openExternal, fetchImpl = globalThis.fetch, timeoutMs = 5 * 60_000 }) {
    this.clientId = clientId;
    this.port = port;
    this.openExternal = openExternal;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  get redirectUri() {
    return `http://127.0.0.1:${this.port}/callback`;
  }

  buildAuthUrl({ state, challenge }) {
    const p = new URLSearchParams({
      client_id: this.clientId,
      response_type: 'code',
      redirect_uri: this.redirectUri,
      scope: 'identify',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'consent',
    });
    return `${AUTHORIZE_URL}?${p.toString()}`;
  }

  /** Lance le flux complet et renvoie le profil { id, username, avatar } et les jetons. */
  async login() {
    if (!this.clientId) throw new Error('Identifiant d’application Discord non configuré.');
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const state = crypto.randomBytes(16).toString('base64url');

    const code = await this.waitForCode({ state }, () => {
      this.openExternal(this.buildAuthUrl({ state, challenge }));
    });

    const tokens = await this.exchangeCode({ code, verifier });
    const profile = await this.fetchProfile(tokens.access_token);
    return {
      profile: { id: profile.id, username: profile.global_name || profile.username, avatar: profile.avatar || null },
      tokens: { accessToken: tokens.access_token, refreshToken: tokens.refresh_token || null, expiresAt: Date.now() + (tokens.expires_in || 0) * 1000 },
    };
  }

  waitForCode({ state }, onReady) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, `http://127.0.0.1:${this.port}`);
        if (url.pathname !== '/callback') {
          res.writeHead(404).end();
          return;
        }
        const finish = (err, code) => {
          if (settled) return;
          settled = true;
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(err
            ? '<p>Connexion annulée. Vous pouvez fermer cette fenêtre.</p>'
            : '<p>Connexion réussie. Vous pouvez revenir dans Projecteur.</p>');
          clearTimeout(timer);
          server.close();
          err ? reject(err) : resolve(code);
        };
        if (url.searchParams.get('error')) return finish(new Error('Connexion Discord refusée.'));
        if (url.searchParams.get('state') !== state) return finish(new Error('État OAuth invalide.'));
        const code = url.searchParams.get('code');
        if (!code) return finish(new Error('Code OAuth absent.'));
        finish(null, code);
      });
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        server.close();
        reject(new Error('Délai de connexion Discord dépassé.'));
      }, this.timeoutMs);
      server.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Impossible d’écouter sur le port ${this.port} : ${err.message}`));
      });
      server.listen(this.port, '127.0.0.1', onReady);
    });
  }

  async exchangeCode({ code, verifier }) {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirectUri,
      client_id: this.clientId,
      code_verifier: verifier,
    });
    const res = await this.fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) throw new Error(`Échange du code Discord refusé (${res.status}).`);
    return res.json();
  }

  async fetchProfile(accessToken) {
    const res = await this.fetch(ME_URL, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new Error(`Profil Discord indisponible (${res.status}).`);
    return res.json();
  }
}

module.exports = { DiscordAuth };
