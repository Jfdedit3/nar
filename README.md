# Projecteur

Client de bureau **Windows** (Electron) pour parcourir un catalogue de films et séries,
gérer ses favoris, son historique et sa reprise de lecture, et lire **des sources que vous
avez le droit d'utiliser**.

Projecteur est un projet indépendant. Il n'est ni affilié à NartyaTeam, ni approuvé par
elle, et n'embarque aucun contenu.

## Ce que fait l'application

- Catalogue, recherche, filtres (langue VF / VOSTFR / VA, fiches vérifiées AniList) et pagination.
- Fiche : affiche, synopsis, note, année, genres, saisons, épisodes et langues disponibles.
- Lecteur HTML5 et HLS (hls.js) avec bascule de langue, reprise de lecture et raccourcis
  (espace, flèches, `F` plein écran).
- Favoris et historique, stockés dans une base **SQLite** locale.
- Connexion **Discord OAuth2** (PKCE, sans secret) ; le jeton est chiffré par Windows.
- Clé d'API **chiffrée** par DPAPI (`safeStorage`) ; refus d'écrire le secret sans chiffrement.
- Limitation automatique des requêtes aux plafonds documentés de l'API.
- Mises à jour automatiques (electron-updater, GitHub Releases) pour la version installée.
- Deux livrables : **installateur `.exe`** (NSIS) et **version portable `.exe`**.

## Ce que l'application ne fait pas, et pourquoi

**1. L'API publique ne fournit que des métadonnées anime/manga.** La spécification publique
(`docs/openapi.yaml` du dépôt NartyaTeam/nartya) ne contient aucune route de films ou de séries.
Projecteur affiche donc ce que l'API renvoie ; il n'invente aucun catalogue. Si vous obtenez
un accès à une API de films officielle, seule la couche `src/main/catalog.js` est à adapter.

**2. Aucune vidéo n'est résolue ni fournie.** La même spécification indique que les routes de
lecture (`/sources/recipe`, `/streams/{id}`) sont réservées à l'application officielle : une
clé d'API reçoit `403`, « pour que l'API ne serve pas de résolveur de vidéos à des services
tiers ». Projecteur **n'appelle jamais ces routes** (un test vérifie ce point) et ne contourne
pas leur restriction. Les hébergeurs dont l'API se sert sont des sites tiers : Projecteur ne
s'y connecte pas.

**3. Lecture uniquement depuis des sources autorisées que vous déclarez.** Le lecteur lit les
flux listés dans `sources.json` (voir plus bas) : votre propre serveur, un hébergement dont
vous détenez les droits, ou une source sous licence. Le dépôt ne contient aucune adresse de
flux.

Le code de NartyaTeam est sous licence ISC. Projecteur n'en reprend aucune ligne : seuls la
spécification publique de l'API et son format ont été consultés.

## Installation (utilisateur)

1. Téléchargez `Projecteur-<version>-x64-setup.exe` (installateur) ou
   `Projecteur-<version>-x64-portable.exe` (sans installation).
2. Lancez-le. Windows peut afficher un avertissement tant que l'exécutable n'est pas signé
   (« Éditeur inconnu ») : vérifiez la provenance avant d'exécuter.
3. Dans **Réglages**, enregistrez votre clé d'API (voir ci-dessous).

> La version portable ne se met pas à jour toute seule : l'application signale seulement
> qu'une nouvelle version existe. Seule la version installée télécharge les mises à jour.

## Configuration

### 1. Clé d'API Nartya

Créez une clé dans l'application Nartya (**Paramètres → Clés d'API**, compte avec Discord
lié). Collez-la dans **Réglages → Clé d'API**. Elle est chiffrée et stockée dans le dossier
des données utilisateur de Projecteur (`%APPDATA%\Projecteur\secrets.json`), jamais en clair.

Limites respectées automatiquement : 60 requêtes/min pour toutes les routes, 20/min de plus
pour la recherche, une nouvelle tentative après `RateLimit-Reset` en cas de `429`. Les réponses
sont mises en cache localement.

### 2. Connexion Discord (facultatif)

1. Créez une application sur <https://discord.com/developers/applications>.
2. Dans **OAuth2 → Redirects**, ajoutez exactement : `http://127.0.0.1:53682/callback`.
3. Copiez l'**Application ID** dans **Réglages → Compte Discord**, puis cliquez sur
   **Se connecter avec Discord**.

Aucun secret client n'est nécessaire (PKCE). Seul le scope `identify` est demandé.

### 3. Sources de lecture autorisées

Créez le fichier `%APPDATA%\Projecteur\sources.json` (le chemin exact est affiché dans
**Réglages**). Un modèle est fourni : `sources.example.json`.

```json
{
  "sources": [
    {
      "slug": "identifiant-de-la-fiche",
      "season": "saison1",
      "episode": 1,
      "lang": "vf",
      "label": "Mon serveur VF",
      "url": "https://media.exemple.com/serie/episode1/index.m3u8"
    }
  ]
}
```

- `slug` : identifiant de la fiche dans le catalogue (visible dans l'adresse de la fiche).
- `season` : identifiant de saison (`saison1`, …) ; `episode` : numéro d'épisode.
- `lang` : `vf`, `vostfr` ou `va`. `url` : `https://` ou `http://`, en `.m3u8` (HLS) ou fichier
  vidéo direct (`.mp4`, `.webm`). Les autres protocoles sont refusés.

Les entrées invalides sont ignorées et signalées dans **Réglages**.

## Compiler depuis les sources

Prérequis : Node.js 22 ou plus récent (le module SQLite intégré `node:sqlite` l'exige).

> **Limite connue** : depuis Linux, la version portable est produite et vérifiée, mais
> l'installateur NSIS ne l'est pas : electron-builder exécute alors l'installateur sous Wine
> pour générer le désinstallateur, et cette étape échoue dans l'environnement de test.
> Pour l'installateur, utilisez le workflow Windows (ci-dessous) sur un runner Windows natif.

```bash
npm install
npm test                      # tests unitaires
xvfb-run -a npm run test:e2e  # bout en bout sous Linux : Electron + faux serveur d'API + ffmpeg
npm run icons                 # régénère assets/icon.png et assets/icon.ico (PIL requis)
npm run dist                  # produit les deux .exe Windows dans dist/
npm start                     # lance l'application en développement
```

Sorties : `dist/Projecteur-0.1.0-x64-setup.exe` (installateur) et
`dist/Projecteur-0.1.0-x64-portable.exe` (portable).

Pour compiler sur Windows, utilisez le workflow `.github/workflows/build-windows.yml`
(déclenchement manuel, ou à chaque tag `v*`) : il produit les mêmes fichiers en artefacts.

### Publication et mises à jour

1. Dans `package.json`, remplacez `"owner": "CHANGE-ME"` par votre compte GitHub.
2. Publiez une release GitHub `v0.1.0` contenant `latest.yml`, le `.exe` d'installation et le
   fichier `.blockmap` produits par `npm run dist`.
3. Pour une vraie diffusion, **signez** les exécutables avec un certificat de signature de code :
   sans signature, Windows SmartScreen et les mises à jour automatiques sont moins fiables.

## Variables d'environnement (facultatives)

| Variable | Rôle |
| --- | --- |
| `PROJECTEUR_API_BASE` | Adresse de l'API (défaut : `https://anime.nartya.app/v1`). |
| `PROJECTEUR_DISCORD_CLIENT_ID` | Identifiant d'application Discord, à défaut de le saisir dans les réglages. |

`PROJECTEUR_E2E_INSECURE_STORAGE=1` existe uniquement pour les tests automatisés : il désactive
le chiffrement des secrets et est **ignoré dans une version empaquetée**.

## Structure

```
src/main/      processus principal : fenêtre, IPC, base SQLite, API, secrets, Discord, mises à jour
src/preload/   pont sécurisé (liste blanche de canaux IPC)
src/renderer/  interface (HTML, CSS, JavaScript sans bundler) et lecteur
test/          tests unitaires (node:test) et test de bout en bout (Electron)
scripts/       génération des icônes
```

## Sécurité

- `contextIsolation`, `sandbox`, pas de `nodeIntegration`, CSP stricte, pas de permissions
  navigateur, liens externes ouverts dans le navigateur par le système.
- Requêtes SQL paramétrées. Identifiants d'API et de route validés avant tout appel.
- Les secrets ne quittent jamais le processus principal : le renderer ne voit jamais la clé.
- Signalement de failles : voir votre politique de sécurité propre au projet.
