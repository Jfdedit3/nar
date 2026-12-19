# Projecteur

Application Windows Electron indépendante pour parcourir des métadonnées et lire des sources vidéo autorisées configurées par l’utilisateur.

## Catalogues

Dans **Réglages**, choisissez Nartya pour les anime ou TMDB pour les films et séries. L’API publique Nartya documentée dans [openapi.yaml](https://github.com/NartyaTeam/nartya/blob/main/docs/openapi.yaml) ne propose pas de catalogue de films et séries généralistes. Aucun accès privé Nartya Movies n’est intégré.

- **Nartya** — créez une clé personnelle `nk_…` depuis Nartya, puis enregistrez-la dans les réglages. La clé donne accès aux métadonnées publiques des anime.
- **TMDB** — créez un compte sur [TMDB](https://www.themoviedb.org/), demandez un accès API dans vos paramètres et copiez le jeton **API Read Access Token** dans les réglages de Projecteur. Choisissez TMDB comme source. Films et séries disposent d’onglets séparés. Le bouton de test vérifie l’accès au catalogue.

This product uses the TMDB API but is not endorsed or certified by TMDB. Consultez les conditions de TMDB avant toute diffusion.

## Discord

1. Créez une application dans le [portail développeur Discord](https://discord.com/developers/applications).
2. Dans **OAuth2**, activez **Public Client** et ajoutez exactement `http://127.0.0.1:53682/callback` aux redirections.
3. Copiez l’Application ID dans **Réglages → Compte Discord**, enregistrez puis connectez-vous.

La connexion utilise OAuth2 avec PKCE et le scope `identify`. Le navigateur système ouvre la page Discord. Le port local 53682 doit être disponible. Ce compte est propre à Projecteur et ne donne pas accès à un compte Nartya.

## Lecture

Les API de métadonnées ne fournissent pas de flux vidéo autorisés. Déclarez vos propres sources dans `%APPDATA%\Projecteur\sources.json` (voir `sources.example.json`). Pour TMDB, les identifiants sont `tmdb-m-123` pour un film avec la saison `film` et l’épisode 1, ou `tmdb-t-123` avec une saison comme `saison1`. Les identifiants exacts sont visibles dans l’adresse de la fiche. Les flux HLS et les fichiers vidéo directs sont pris en charge.

Les clés et jetons sont protégés par le stockage sécurisé du système. L’application refuse leur enregistrement si le chiffrement est indisponible.

## Développement

```powershell
npm ci
npm test
npm start
npm run dist
```

Le workflow **Build Windows** produit les exécutables dans les artefacts GitHub Actions. L’installateur est recommandé pour les mises à jour. Pour activer la publication des mises à jour, configurez le dépôt GitHub dans `package.json` et publiez les fichiers de mise à jour dans une release. Les exécutables non signés peuvent déclencher SmartScreen.

## Limites

Les films et séries de TMDB sont des métadonnées. Les langues et la disponibilité de lecture dépendent des sources autorisées configurées. La connexion Discord réelle nécessite votre Application ID et une configuration Discord valide.
