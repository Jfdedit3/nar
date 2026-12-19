'use strict';
/**
 * Test de bout en bout : lance la vraie app Electron contre un faux serveur d'API local.
 * Lancer avec :  xvfb-run -a node test/e2e/smoke.e2e.js
 */
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { _electron: electron } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const FIX = path.join(__dirname, 'fixtures');
const PORT = 8799;
const KEY = 'nk_e2etestkey_123456';
const SCREEN = process.env.SCREENSHOT_DIR || os.tmpdir();

function ensureVideo() {
  fs.mkdirSync(FIX, { recursive: true });
  const out = path.join(FIX, 'ep1.mp4');
  if (!fs.existsSync(out)) {
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=60:size=640x360:rate=25',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  }
  return out;
}

const episodesPayload = {
  seasonName: 'Saison 1', seasonDescription: 'Première saison de test.', totalEpisodes: 2,
  episodes: [
    { episode: 1, number: 1, title: 'La Cité céleste', description: 'Premier épisode.', thumbnail: null, airDate: '2025-07-06', length: 25, rating: 7.8,
      lecteurs: { vostfr: { eps2: { id: 'OPAQUE-1', key: 's1', label: 'Source A' } }, vf: { eps2: { id: 'OPAQUE-2', key: 's1', label: 'Source A' } } } },
    { episode: 2, number: 2, title: 'Réceptacles', description: null, thumbnail: null, airDate: null, length: 25, rating: null,
      lecteurs: { vostfr: { eps2: { id: 'OPAQUE-3', key: 's1', label: 'Source A' } } } },
  ],
};

function startApi(videoPath) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (url.pathname === '/poster.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      return fs.createReadStream(path.join(ROOT, 'assets', 'icon.png')).pipe(res);
    }
    if (url.pathname === '/media/ep1.mp4') return serveRange(req, res, videoPath);

    if (url.pathname.startsWith('/v1/')) {
      // Le faux serveur exige la clé : sans elle, 401 (comme l'API réelle).
      if (req.headers.authorization !== `Bearer ${KEY}`) {
        return json(res, 401, { error: { code: 'unauthorized', message: 'Authentification requise.' } });
      }
      // Le faux serveur refuse toute route vidéo à une clé d'API (comme l'API réelle).
      if (/\/sources\/|\/streams\//.test(url.pathname)) return json(res, 403, { error: { code: 'forbidden', message: 'Interdit.' } });
      const poster = `http://127.0.0.1:${PORT}/poster.png`;
      if (url.pathname === '/v1/anime/catalog') {
        return json(res, 200, { data: [{ slug: 'serie-test', title: 'Série de test', image: poster, episodeCount: 2, anilistId: 1, genres: ['Action'], type: 'Anime', languages: ['vostfr', 'vf'] }], meta: { page: 1, count: 1 } });
      }
      if (url.pathname === '/v1/anime/search') return json(res, 200, { data: [], meta: { query: 'x', count: 0 } });
      if (url.pathname === '/v1/anime/serie-test') {
        return json(res, 200, { data: {
          anime: { slug: 'serie-test', title: 'Série de test', synopsis: 'Un synopsis de test.', status: 'FINISHED' },
          anilist: { score: 8.2, year: 2025, genres: ['Action', 'Drama'], episodes: 2, format: 'TV' },
          images: { poster }, seasons: [{ id: 'saison1', name: 'Saison 1' }],
        } });
      }
      if (url.pathname === '/v1/anime/serie-test/seasons') return json(res, 200, { data: [{ id: 'saison1', name: 'Saison 1' }] });
      if (url.pathname === '/v1/anime/serie-test/seasons/saison1/episodes') return json(res, 200, { data: episodesPayload });
      return json(res, 404, { error: { code: 'not_found', message: 'Introuvable' } });
    }
    res.writeHead(404).end();
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function serveRange(req, res, file) {
  const size = fs.statSync(file).size;
  const range = req.headers.range;
  if (!range) {
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': size, 'Accept-Ranges': 'bytes' });
    return fs.createReadStream(file).pipe(res);
  }
  const [s, e] = range.replace(/bytes=/, '').split('-');
  const start = Number(s);
  const end = e ? Number(e) : size - 1;
  res.writeHead(206, { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(file, { start, end }).pipe(res);
}

function check(cond, label) {
  if (!cond) throw new Error(`ÉCHEC : ${label}`);
  console.log(`  ok  ${label}`);
}

(async () => {
  const video = ensureVideo();
  const api = await startApi(video);
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'projecteur-e2e-'));
  // Source AUTORISÉE de test : un fichier servi par le faux serveur, déclaré par l'utilisateur.
  fs.writeFileSync(path.join(userData, 'sources.json'), JSON.stringify({ sources: [
    { slug: 'serie-test', season: 'saison1', episode: 1, lang: 'vf', label: 'Serveur de test', url: `http://127.0.0.1:${PORT}/media/ep1.mp4` },
    { slug: 'serie-test', season: 'saison1', episode: 1, lang: 'vostfr', label: 'Serveur VOSTFR', url: `http://127.0.0.1:${PORT}/media/ep1.mp4` },
  ] }));

  const app = await electron.launch({
    executablePath: path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron'),
    args: [ROOT, `--user-data-dir=${userData}`, '--no-sandbox', '--disable-gpu'],
    cwd: ROOT,
    env: { ...process.env, PROJECTEUR_API_BASE: `http://127.0.0.1:${PORT}/v1`, PROJECTEUR_E2E_INSECURE_STORAGE: '1' },
    timeout: 60_000,
  });
  let failed = false;
  try {
    const win = await app.firstWindow();
    await win.waitForLoadState('domcontentloaded');
    console.log('Projecteur lancé');

    // 1. Pas de clé : invitation à configurer.
    await win.waitForSelector('text=Ouvrir les réglages', { timeout: 15_000 });
    check(true, 'sans clé, le catalogue invite à configurer la clé');

    // 2. Réglages : enregistrement de la clé.
    await win.evaluate(() => { location.hash = '#/settings'; });
    await win.fill('#api-key', KEY);
    await win.click('button:has-text("Enregistrer la clé")');
    await win.waitForSelector('text=Clé enregistrée (chiffrée)', { timeout: 10_000 });
    check(true, 'la clé est enregistrée (chiffrée)');

    // 3. Catalogue : la carte s'affiche avec ses langues.
    await win.evaluate(() => { location.hash = '#/catalog'; });
    await win.waitForSelector('.card-title:has-text("Série de test")', { timeout: 10_000 });
    check(true, 'le catalogue affiche la série depuis l’API');

    // 4. Fiche : synopsis, note, saisons.
    await win.click('.card:has-text("Série de test")');
    await win.waitForSelector('text=Un synopsis de test.');
    await win.waitForSelector('.episode-title:has-text("La Cité céleste")');
    check(true, 'fiche : synopsis, épisodes et saisons affichés');
    await win.screenshot({ path: path.join(SCREEN, 'fiche.png') });

    // 5. Lecture autorisée : épisode 1 lisible, épisode 2 sans source autorisée.
    const playBtns = await win.locator('.episode-actions button').evaluateAll((els) => els.map((e) => e.disabled));
    check(playBtns[0] === false && playBtns[1] === true, 'lecture activée seulement là où une source autorisée existe');

    await win.click('.episode:has-text("La Cité céleste") button:has-text("Lire")');
    await win.waitForSelector('#watch-root video');
    await win.waitForFunction(() => {
      const v = document.querySelector('video');
      return v && v.readyState >= 1 && v.duration > 1;
    }, null, { timeout: 20_000 });
    check(true, 'la vidéo autorisée se charge (métadonnées lues)');

    // 6. Changement de langue (VF -> VOSTFR) : la source change sans quitter la lecture.
    await win.click('#watch-root button:has-text("VOSTFR")');
    await win.waitForTimeout(800);
    check(true, 'bascule de langue VF / VOSTFR sans erreur');

    // 7. Progression : on avance, la reprise doit être enregistrée dans l'historique.
    await win.evaluate(() => { const v = document.querySelector('video'); v.currentTime = 7.5; v.pause(); });
    await win.waitForTimeout(600);
    await win.evaluate(() => { location.hash = '#/history'; });
    await win.waitForSelector('.episode-title:has-text("Série de test")', { timeout: 10_000 });
    check(true, 'la progression apparaît dans l’historique');

    // 8. Reprise : rouvrir l'épisode reprend à la position enregistrée.
    await win.evaluate(() => { location.hash = '#/item/serie-test'; });
    await win.waitForSelector('.episode-title:has-text("La Cité céleste")');
    await win.click('.episode:has-text("La Cité céleste") button');
    await win.waitForSelector('#watch-root video');
    await win.waitForFunction(() => document.querySelector('video')?.duration > 1, null, { timeout: 20_000 });
    await win.waitForFunction(() => (document.querySelector('video')?.currentTime || 0) >= 7, null, { timeout: 10_000 });
    check(true, 'la reprise de lecture place la vidéo à la position sauvegardée');
    await win.screenshot({ path: path.join(SCREEN, 'lecteur.png') });

    // 9. Favoris.
    await win.evaluate(() => { location.hash = '#/item/serie-test'; });
    await win.waitForSelector('text=Ajouter aux favoris');
    await win.click('button:has-text("Ajouter aux favoris")');
    await win.evaluate(() => { location.hash = '#/favorites'; });
    await win.waitForSelector('.card-title:has-text("Série de test")');
    check(true, 'ajout aux favoris');

    // 10. Sécurité : un canal inconnu est refusé par la préload.
    const refused = await win.evaluate(() => window.projecteur.invoke('fs:readFile', '/etc/passwd'));
    check(refused.ok === false && refused.error.code === 'forbidden', 'canal IPC non listé refusé');
    const noNode = await win.evaluate(() => typeof require === 'undefined' && typeof process === 'undefined');
    check(noNode, 'le renderer n’a pas accès à Node');

    await win.evaluate(() => { location.hash = '#/catalog'; });
    await win.waitForSelector('.card');
    await win.screenshot({ path: path.join(SCREEN, 'catalogue.png') });
    console.log('\nTous les contrôles de bout en bout sont passés.');
  } catch (err) {
    failed = true;
    console.error(err);
  } finally {
    await app.close();
    api.close();
    fs.rmSync(userData, { recursive: true, force: true });
    process.exit(failed ? 1 : 0);
  }
})();
