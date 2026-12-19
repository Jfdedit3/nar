'use strict';

// Accès API : tout passe par la préload (liste blanche de canaux, pas de Node ici).
async function call(channel, ...args) {
  const res = await window.projecteur.invoke(channel, ...args);
  if (!res.ok) {
    const err = new Error(res.error.message);
    err.code = res.error.code;
    throw err;
  }
  return res.data;
}

// Construction du DOM sans innerHTML pour ne jamais interpréter de texte venu de l'API.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const LANG_LABEL = { vf: 'VF', vostfr: 'VOSTFR', va: 'VA' };
const badge = (lang, extra = '') => el('span', { class: `badge ${lang}${extra ? ` ${extra}` : ''}`, text: LANG_LABEL[lang] || lang.toUpperCase() });

function safeImage(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch { return null; }
}

function poster(url, alt) {
  const src = safeImage(url);
  if (!src) return el('div', { class: 'poster-placeholder', 'aria-label': alt });
  return el('img', { src, alt, loading: 'lazy', decoding: 'async' });
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60).toString().padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function notice(text, kind = '') {
  const box = document.getElementById('notice');
  box.className = `notice ${kind}`.trim();
  box.textContent = text;
  box.hidden = !text;
  if (text && kind === 'ok') setTimeout(() => { box.hidden = true; }, 4000);
}

function setView(...nodes) {
  const view = document.getElementById('view');
  view.replaceChildren(...nodes);
  view.scrollTop = 0;
}

function fail(err) {
  if (err.code === 'no_key') {
    notice('Ajoutez votre clé d’API dans les réglages pour charger le catalogue.', '');
  } else {
    notice(err.message || 'Une erreur est survenue.', 'error');
  }
}

const state = {
  filters: { search: '', lang: '', verified: false, page: 1, kind: 'movie' },
  status: null,
};

const parse = (hash) => {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || 'catalog', args: parts.slice(1), query: new URLSearchParams(query) };
};

function navigate(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

function markNav(name) {
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));
}

// ----- Catalogue -----
async function viewCatalog() {
  markNav('catalog');
  const f = state.filters;
  const status = state.status;
  document.getElementById('filter-lang').disabled = status?.provider === 'tmdb';
  document.getElementById('filter-verified').disabled = status?.provider === 'tmdb';
  if (status && (status.provider === 'tmdb' ? !status.hasTmdbToken : !status.hasApiKey)) {
    return setView(el('div', { class: 'empty' },
      el('p', { text: 'Configurez la clé du catalogue sélectionné dans les réglages.' }),
      el('button', { class: 'btn primary', onclick: () => navigate('#/settings'), text: 'Ouvrir les réglages' })));
  }
  const grid = el('div', { class: 'grid' }, el('p', { class: 'muted', text: 'Chargement…' }));
  const title = el('h1', { text: f.search ? `Résultats pour « ${f.search} »` : 'Catalogue' });
  const pager = el('div', { class: 'pager' });
  const tmdbTabs = status?.provider === 'tmdb' && el('div', { class: 'tabs' },
    ...[['movie', 'Films'], ['tv', 'Séries']].map(([kind, label]) => el('button', {
      class: 'tab' + (f.kind === kind ? ' active' : ''), text: label,
      onclick: () => { f.kind = kind; f.page = 1; route(); },
    })));
  setView(title, ...(tmdbTabs ? [tmdbTabs] : []), grid, pager);
  try {
    const data = await call('catalog:list', { search: f.search, lang: f.lang, verified: f.verified, page: f.page, kind: f.kind });
    grid.replaceChildren(...(data.items.length ? data.items.map(cardFor) : [el('p', { class: 'empty', text: 'Aucun résultat.' })]));
    pager.replaceChildren(
      el('button', { class: 'btn', disabled: f.page <= 1, onclick: () => { state.filters.page -= 1; route(); }, text: '← Précédent' }),
      el('span', { text: `Page ${f.page}` }),
      el('button', { class: 'btn', disabled: data.items.length === 0 || (data.totalPages != null && f.page >= Math.min(data.totalPages, 500)), onclick: () => { state.filters.page += 1; route(); }, text: 'Suivant →' }),
    );
  } catch (err) {
    grid.replaceChildren(el('p', { class: 'empty', text: 'Impossible de charger le catalogue.' }));
    fail(err);
  }
}

function cardFor(item) {
  return el('button', { class: 'card', onclick: () => navigate(`#/item/${item.slug}`), 'aria-label': item.title },
    poster(item.poster, item.title),
    el('div', { class: 'card-title', text: item.title }),
    el('div', { class: 'card-meta', text: [item.kind, item.episodeCount ? `${item.episodeCount} épisodes` : null].filter(Boolean).join(' · ') }),
    el('div', { class: 'badges' }, (item.languages || []).map((l) => badge(l))),
  );
}

// ----- Fiche -----
async function viewDetail(slug) {
  markNav('');
  const wrap = el('div', { class: 'detail' }, el('p', { class: 'muted', text: 'Chargement…' }));
  setView(wrap);
  try {
    const d = await call('catalog:detail', slug);
    const favBtn = el('button', { class: `btn${d.isFavorite ? ' active' : ''}`, text: d.isFavorite ? '★ Dans les favoris' : '☆ Ajouter aux favoris' });
    favBtn.addEventListener('click', async () => {
      try {
        const { favorite } = await call('library:favorites:toggle', { id: d.id, title: d.title, poster: d.poster, kind: d.kind });
        favBtn.textContent = favorite ? '★ Dans les favoris' : '☆ Ajouter aux favoris';
        favBtn.classList.toggle('active', favorite);
      } catch (err) { fail(err); }
    });
    const facts = el('div', { class: 'facts' },
      d.score != null && el('span', {}, 'Note ', el('strong', { text: `${d.score}/10` })),
      d.year && el('span', {}, 'Année ', el('strong', { text: d.year })),
      d.status && el('span', {}, 'Statut ', el('strong', { text: d.status })),
      d.episodeCount && el('span', {}, 'Épisodes ', el('strong', { text: d.episodeCount })),
    );
    const seasonsBox = el('div', {}, el('p', { class: 'muted', text: 'Chargement des saisons…' }));
    wrap.replaceChildren(
      el('div', { class: 'hero' },
        poster(d.poster, d.title),
        el('div', {},
          el('h1', { class: 'hero-title', text: d.title }),
          d.titleNative && el('div', { class: 'hero-sub', text: d.titleNative }),
          el('div', { class: 'badges' }, (d.genres || []).map((g) => el('span', { class: 'badge', text: g }))),
          facts,
          el('p', { class: 'synopsis', text: d.synopsis || 'Pas de synopsis disponible.' }),
          el('div', { class: 'btn-row' }, favBtn),
        ),
      ),
      seasonsBox,
    );
    renderSeasons(d, seasonsBox);
  } catch (err) {
    wrap.replaceChildren(el('p', { class: 'empty', text: 'Fiche indisponible.' }));
    fail(err);
  }
}

async function renderSeasons(detail, box) {
  try {
    const seasons = detail.seasons?.length ? detail.seasons : await call('catalog:seasons', detail.slug);
    if (!seasons.length) return box.replaceChildren(el('p', { class: 'muted', text: 'Aucune saison disponible.' }));
    const tabs = el('div', { class: 'tabs' });
    const episodesBox = el('div', { class: 'episodes' });
    box.replaceChildren(el('h2', { text: 'Saisons et épisodes' }), tabs, episodesBox);
    const select = async (season, tab) => {
      tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
      episodesBox.replaceChildren(el('p', { class: 'muted', text: 'Chargement…' }));
      try {
        const data = await call('catalog:episodes', detail.slug, season.id);
        episodesBox.replaceChildren(
          ...(data.seasonDescription ? [el('p', { class: 'muted', text: data.seasonDescription })] : []),
          ...(data.episodes.length ? data.episodes.map((e) => episodeRow(detail, season, e)) : [el('p', { class: 'muted', text: 'Aucun épisode.' })]),
        );
      } catch (err) {
        episodesBox.replaceChildren(el('p', { class: 'muted', text: 'Épisodes indisponibles.' }));
        fail(err);
      }
    };
    seasons.forEach((s, i) => {
      const tab = el('button', { class: 'tab', text: s.name || s.id });
      tab.addEventListener('click', () => select(s, tab));
      tabs.append(tab);
      if (i === 0) select(s, tab);
    });
  } catch (err) {
    box.replaceChildren(el('p', { class: 'muted', text: 'Saisons indisponibles.' }));
    fail(err);
  }
}

function episodeRow(detail, season, e) {
  const langs = e.languages || [];
  const canPlay = (e.authorizedLangs || []).length > 0;
  const bar = el('div', { class: 'progress' }, el('span'));
  if (e.progress && e.progress.duration > 0) {
    const pct = Math.min(100, (e.progress.position / e.progress.duration) * 100);
    bar.firstChild.style.width = `${pct}%`;
  }
  const play = el('button', {
    class: 'btn primary small',
    disabled: !canPlay,
    text: e.progress && !e.progress.completed && e.progress.position > 5 ? 'Reprendre' : 'Lire',
    onclick: () => navigate(`#/watch/${detail.slug}/${season.id}/${e.number}`),
  });
  return el('div', { class: 'episode' },
    el('div', { class: 'episode-num', text: e.number }),
    el('div', {},
      el('div', { class: 'episode-title', text: e.title }),
      el('div', { class: 'episode-meta', text: [e.airDate, e.length ? `${e.length} min` : null].filter(Boolean).join(' · ') }),
      el('div', { class: 'badges', style: undefined }, langs.map((l) => badge(l)), canPlay ? null : el('span', { class: 'badge', text: 'aucune source autorisée' })),
      bar,
    ),
    el('div', { class: 'episode-actions' }, play),
  );
}

// ----- Bibliothèque -----
async function viewFavorites() {
  markNav('favorites');
  const items = await call('library:favorites:list').catch((err) => { fail(err); return []; });
  setView(el('h1', { text: 'Favoris' }),
    items.length
      ? el('div', { class: 'grid' }, items.map((f) => cardFor({ slug: f.id, title: f.title, poster: f.poster, kind: f.kind, languages: [] })))
      : el('p', { class: 'empty', text: 'Aucun favori pour le moment.' }));
}

async function viewHistory() {
  markNav('history');
  const items = await call('library:history:list').catch((err) => { fail(err); return []; });
  const clear = el('button', { class: 'btn danger', text: 'Effacer l’historique', onclick: async () => {
    if (!confirm('Effacer tout l’historique et les reprises de lecture ?')) return;
    await call('library:history:clear');
    route();
  } });
  setView(
    el('div', { class: 'btn-row', style: undefined }, el('h1', { text: 'Historique' }), clear),
    items.length
      ? el('div', { class: 'episodes' }, items.map((h) => {
        const pct = h.duration ? Math.min(100, (h.position / h.duration) * 100) : 0;
        const bar = el('div', { class: 'progress' }, el('span'));
        bar.firstChild.style.width = `${pct}%`;
        return el('div', { class: 'episode' },
          el('div', { class: 'episode-num', text: h.episode }),
          el('div', {},
            el('div', { class: 'episode-title', text: h.title }),
            el('div', { class: 'episode-meta', text: `${h.completed ? 'Terminé' : `Arrêté à ${formatTime(h.position)}`} · ${new Date(h.updatedAt).toLocaleString('fr-FR')}` }),
            bar),
          el('div', { class: 'episode-actions' }, el('button', { class: 'btn small primary', text: h.completed ? 'Revoir' : 'Reprendre',
            onclick: () => navigate(`#/watch/${h.itemId}/${h.seasonId}/${h.episode}`) })),
        );
      }))
      : el('p', { class: 'empty', text: 'Votre historique est vide.' }));
}

// ----- Réglages -----
async function viewSettings() {
  markNav('settings');
  const status = await call('settings:status');
  state.status = status;
  renderSidebarFoot();

  const providerSelect = el('select', { id: 'catalog-provider' },
    el('option', { value: 'nartya', text: 'Nartya — anime' }),
    el('option', { value: 'tmdb', text: 'TMDB — films et séries' }));
  providerSelect.value = status.provider || 'nartya';
  providerSelect.addEventListener('change', async () => {
    try {
      await call('settings:setProvider', providerSelect.value);
      state.filters.page = 1;
      notice('Catalogue sélectionné.', 'ok');
      viewSettings();
    } catch (err) { fail(err); }
  });
  const tmdbInput = el('input', { type: 'password', autocomplete: 'off', id: 'tmdb-token', placeholder: 'Jeton de lecture TMDB' });
  const saveTmdb = el('button', { class: 'btn primary', text: 'Enregistrer le jeton', onclick: async () => {
    try { await call('settings:setTmdbToken', tmdbInput.value); tmdbInput.value = ''; notice('Jeton enregistré.', 'ok'); viewSettings(); }
    catch (err) { fail(err); }
  } });
  const clearTmdb = el('button', { class: 'btn danger', disabled: !status.hasTmdbToken, text: 'Supprimer le jeton', onclick: async () => {
    try { await call('settings:clearTmdbToken'); viewSettings(); } catch (err) { fail(err); }
  } });

  const keyInput = el('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'nk_…', id: 'api-key' });
  const saveKey = el('button', { class: 'btn primary', text: 'Enregistrer la clé', onclick: async () => {
    try { await call('settings:setApiKey', keyInput.value); keyInput.value = ''; notice('Clé enregistrée.', 'ok'); viewSettings(); }
    catch (err) { notice(err.message, 'error'); }
  } });
  const clearKey = el('button', { class: 'btn danger', disabled: !status.hasApiKey, text: 'Supprimer la clé', onclick: async () => {
    await call('settings:clearApiKey'); notice('Clé supprimée.', 'ok'); viewSettings();
  } });

  const clientInput = el('input', { type: 'text', value: status.discordClientId || '', placeholder: 'Identifiant d’application Discord', spellcheck: 'false', id: 'discord-client' });
  const saveClient = el('button', { class: 'btn', text: 'Enregistrer', onclick: async () => {
    try { await call('settings:setDiscordClientId', clientInput.value); notice('Identifiant enregistré.', 'ok'); viewSettings(); }
    catch (err) { notice(err.message, 'error'); }
  } });
  const discordBtn = status.discordUser
    ? el('button', { class: 'btn danger', text: `Se déconnecter (${status.discordUser.username})`, onclick: async () => { await call('auth:discord:logout'); viewSettings(); } })
    : el('button', { class: 'btn primary', text: 'Se connecter avec Discord', disabled: !status.discordClientId, onclick: async () => {
      discordBtn.disabled = true;
      try { await call('auth:discord:login'); notice('Connecté avec Discord.', 'ok'); viewSettings(); }
      catch (err) { notice(err.message, 'error'); }
      finally { discordBtn.disabled = false; }
    } });

  const testCatalog = el('button', { class: 'btn', text: 'Tester le catalogue sélectionné', onclick: async () => {
    try { await call('settings:testCatalog', providerSelect.value); notice('Connexion au catalogue réussie.', 'ok'); }
    catch (err) { fail(err); }
  } });

  const updateInfo = el('p', { class: 'hint', id: 'update-state', text: 'Vérification non lancée.' });
  const checkBtn = el('button', { class: 'btn', text: 'Vérifier les mises à jour', onclick: () => call('updates:check') });

  setView(
    el('h1', { text: 'Réglages' }),
    el('section', { class: 'panel' },
      el('h2', { text: 'Catalogue' }),
      el('div', { class: 'field' }, el('label', { for: 'catalog-provider', text: 'Source des métadonnées' }), providerSelect),
      el('p', { class: 'hint', text: 'Nartya fournit les anime. TMDB fournit les films et séries, sans flux vidéo.' }),
      el('div', { class: 'field' }, el('label', { for: 'tmdb-token', text: 'Jeton de lecture TMDB' }), tmdbInput),
      el('p', { class: 'hint', text: status.hasTmdbToken ? 'Jeton enregistré (chiffré).' : 'Créez un jeton API Read Access dans les réglages de votre compte TMDB.' }),
      el('div', { class: 'btn-row' }, saveTmdb, clearTmdb),
      el('p', { class: 'hint', text: 'This product uses the TMDB API but is not endorsed or certified by TMDB.' }),
      testCatalog,
    ),
    el('section', { class: 'panel' },
      el('h2', { text: 'Clé d’API Nartya' }),
      el('div', { class: 'status-line' }, el('span', { class: `dot ${status.hasApiKey ? 'ok' : 'no'}` }),
        el('span', { text: status.hasApiKey ? 'Clé enregistrée (chiffrée)' : 'Aucune clé enregistrée' })),
      el('p', { class: 'hint', text: 'Créez une clé dans l’application Nartya (Paramètres → Clés d’API). Elle est en lecture seule, limitée à 60 requêtes par minute, et Projecteur respecte ce plafond automatiquement.' }),
      el('div', { class: 'field' }, el('label', { for: 'api-key', text: 'Nouvelle clé' }), keyInput),
      el('div', { class: 'btn-row' }, saveKey, clearKey),
      !status.secureStorage && el('p', { class: 'notice error', text: 'Le chiffrement du système est indisponible : la clé ne peut pas être enregistrée en sécurité.' }),
    ),
    el('section', { class: 'panel' },
      el('h2', { text: 'Compte Discord' }),
      el('p', { class: 'hint', text: 'Activez « Public Client » dans OAuth2 sur votre application Discord pour utiliser PKCE sans secret. Ajoutez http://127.0.0.1:53682/callback comme URL de redirection dans le portail développeur Discord.' }),
      el('div', { class: 'field' }, el('label', { for: 'discord-client', text: 'Identifiant d’application' }), clientInput),
      el('div', { class: 'btn-row' }, saveClient, discordBtn),
    ),
    el('section', { class: 'panel' },
      el('h2', { text: 'Sources de lecture autorisées' }),
      el('p', { class: 'hint', text: 'Projecteur ne fournit aucune vidéo. Vous lisez uniquement les flux que vous déclarez dans le fichier ci-dessous (serveur personnel ou hébergement dont vous avez les droits).' }),
      el('p', {}, el('code', { text: status.sourcesFile })),
      el('p', { class: 'hint', text: `${status.sourcesCount} source(s) valide(s).` }),
      ...(status.sourcesWarnings || []).map((w) => el('p', { class: 'notice', text: w })),
      el('p', { class: 'hint', text: 'Format : { "sources": [ { "slug": "identifiant-de-la-fiche", "season": "saison1", "episode": 1, "lang": "vf", "label": "Mon serveur", "url": "https://…/index.m3u8" } ] }' }),
    ),
    el('section', { class: 'panel' },
      el('h2', { text: 'Application' }),
      el('p', { text: `Version ${status.version}` }),
      el('div', { class: 'btn-row' }, checkBtn),
      updateInfo,
    ),
  );

  window.projecteur.on('update:status', (s) => {
    const labels = {
      checking: 'Recherche de mise à jour…',
      none: 'Vous êtes à jour.',
      available: `Mise à jour ${s.version} disponible, téléchargement…`,
      downloading: `Téléchargement : ${s.percent} %`,
      ready: `Mise à jour ${s.version} prête.`,
      error: `Erreur de mise à jour : ${s.message}`,
    };
    updateInfo.textContent = labels[s.state] || '';
  });
}

function renderSidebarFoot() {
  const foot = document.getElementById('sidebar-foot');
  const user = state.status?.discordUser;
  foot.textContent = user ? `Connecté : ${user.username}` : 'Non connecté';
}

// ----- Recherche et filtres -----
function bindToolbar() {
  const search = document.getElementById('search-input');
  const lang = document.getElementById('filter-lang');
  const verified = document.getElementById('filter-verified');
  document.getElementById('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    state.filters.search = search.value.trim();
    state.filters.page = 1;
    navigate('#/catalog');
    if (location.hash === '#/catalog') route();
  });
  lang.addEventListener('change', () => { state.filters.lang = lang.value; state.filters.page = 1; navigate('#/catalog'); if (location.hash === '#/catalog') route(); });
  verified.addEventListener('change', () => { state.filters.verified = verified.checked; state.filters.page = 1; if (location.hash === '#/catalog') route(); else navigate('#/catalog'); });
  // Raccourci clavier : Ctrl+K place le curseur dans la recherche.
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); search.focus(); }
  });
}

// ----- Routeur -----
async function route() {
  window.Player?.teardown();
  const { name, args, query } = parse(location.hash);
  document.getElementById('notice').hidden = true;
  if (!state.status) {
    state.status = await call('settings:status').catch(() => ({ hasApiKey: false, secureStorage: true }));
    renderSidebarFoot();
  }
  if (name === 'item') return viewDetail(args[0]);
  if (name === 'watch') return window.Player.renderWatch({ slug: args[0], seasonId: args[1], episode: Number(args[2]), lang: query.get('lang') }, { call, el, setView, navigate, notice, fail, formatTime, markNav, badge });
  if (name === 'favorites') return viewFavorites();
  if (name === 'history') return viewHistory();
  if (name === 'settings') return viewSettings();
  return viewCatalog();
}

window.addEventListener('hashchange', () => route());
window.addEventListener('DOMContentLoaded', () => {
  bindToolbar();
  if (!location.hash) location.hash = '#/catalog';
  route();
});

