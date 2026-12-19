'use strict';

const fs = require('node:fs');

const LANGS = ['vf', 'vostfr', 'va'];

/**
 * Sources de lecture AUTORISÉES, fournies par l'utilisateur dans son fichier
 * `sources.json` (il décrit ses propres flux : serveur personnel, hébergement
 * qu'il possède ou dont il a les droits). Projecteur n'en apporte aucune et ne
 * résout jamais de vidéo à partir d'un site tiers.
 *
 * Format :
 * { "sources": [ { "slug": "...", "season": "saison1", "episode": 1,
 *                  "lang": "vf", "label": "Mon serveur", "url": "https://.../index.m3u8" } ] }
 */
function parseSources(raw) {
  const warnings = [];
  const list = Array.isArray(raw?.sources) ? raw.sources : [];
  const sources = [];
  list.forEach((s, i) => {
    const problems = [];
    if (!/^[a-z0-9][a-z0-9-]{0,120}$/.test(String(s?.slug || ''))) problems.push('slug invalide');
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(String(s?.season || ''))) problems.push('saison invalide');
    if (!Number.isInteger(s?.episode) || s.episode < 0) problems.push('épisode invalide');
    if (!LANGS.includes(s?.lang)) problems.push('langue inconnue (vf, vostfr ou va)');
    let url = null;
    try {
      const u = new URL(String(s?.url || ''));
      if (u.protocol === 'https:' || u.protocol === 'http:') url = u.toString();
      else problems.push('protocole non supporté');
    } catch {
      problems.push('URL invalide');
    }
    if (problems.length) {
      warnings.push(`Entrée ${i + 1} ignorée : ${problems.join(', ')}.`);
      return;
    }
    sources.push({
      slug: s.slug,
      season: s.season,
      episode: s.episode,
      lang: s.lang,
      label: String(s.label || s.lang.toUpperCase()).slice(0, 60),
      url,
      type: /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'native',
    });
  });
  return { sources, warnings };
}

function loadSources(file) {
  if (!file || !fs.existsSync(file)) return { sources: [], warnings: [] };
  try {
    return parseSources(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (err) {
    return { sources: [], warnings: [`sources.json illisible : ${err.message}`] };
  }
}

function sourcesFor(all, { slug, season, episode }) {
  return all.filter((s) => s.slug === slug && s.season === season && s.episode === Number(episode));
}

module.exports = { parseSources, loadSources, sourcesFor, LANGS };
