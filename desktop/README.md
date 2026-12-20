# z4 Anime

Client Windows adapté du client public Nartya Anime (licence ISC). Le script récupère une révision précise et applique les modifications z4 Anime.

Le Hub, son ouverture et ses fenêtres promotionnelles ont été retirés. Les écrans communautaires et les annonces du client amont ne sont plus proposés sur le bureau. Le catalogue, les épisodes, les mangas, le lecteur et la synchronisation du compte utilisent encore les services Nartya. La connexion Discord passe par Supabase et le compte Nartya. Une clé nk_ seule ne donne pas accès à la lecture.

## Anime4K

Dans **Réglages → Lecture**, activez Anime4K et choisissez un mode adapté à la source.

- **Rendu** : « Qualité » vise une sortie UHD jusqu’à 3840 × 2160 ; « Performance » plafonne la sortie à 1080p pour soulager le GPU. Changer ce réglage redémarre le rendu.
- **Netteté, contraste, saturation** : curseurs de 0 à 100 (50 reproduit le rendu d’origine). Ils s’appliquent immédiatement, sans reconstruire le pipeline.
- **Compteur FPS** : affiche en haut à gauche les images présentées par seconde, la cadence de la source et la résolution de sortie.

La présentation vise au maximum 60 Hz et répète les images entre les frames source. **Aucune interpolation de mouvement n’est effectuée** : une interpolation réelle vers 60 images par seconde demande un estimateur de mouvement (flux optique ou réseau neuronal) dont le coût GPU dépasse les configurations courantes ; elle n’est pas implémentée. La fluidité dépend du GPU, du pilote, de WebGPU et de l’écran.

En cas d’échec GPU ou de perte du périphérique graphique, le lecteur revient automatiquement à la vidéo normale, le mode Anime4K est désactivé et la cause est conservée pour la page Diagnostics. Le moteur `anime4k-webgpu` (≈ 3,5 Mo) est chargé seulement à l’activation, dans un fichier séparé.

## Clé du catalogue manga

La clé `nk_…` facultative est enregistrée dans le coffre du système : **Windows Credential Manager** sous Windows, **Android Keystore** (plugin `@aparajita/capacitor-secure-storage`) sous Android. Une ancienne clé stockée dans le `localStorage` est migrée automatiquement puis effacée, sans perte. Si le coffre est indisponible, la clé n’est pas enregistrée : aucun repli en clair.

## Diagnostics

**Réglages → Diagnostics** (ou `/settings/diagnostics`) affiche l’état de l’API, de la connexion, du lecteur Anime4K et du GPU, ainsi que l’état du catalogue manga. Le bouton **Copier le rapport** produit un texte nettoyé : jetons, clés, courriels, identifiants et paramètres d’URL sont masqués avant affichage et copie.

## Compilation Windows

Prérequis Git, Node.js 22, Rust stable et outils C++ Visual Studio.

```powershell
node desktop/prepare.mjs
Set-Location desktop/upstream
Copy-Item .env.example .env
npm ci
npm run tauri:bundle
```

Le workflow **z4 Anime Windows** produit l’installateur NSIS. Les services de catalogue et de compte dépendent des autorisations et de la disponibilité de Nartya. La licence ISC du client est conservée dans `desktop/upstream/LICENSE`. Vérifiez les autorisations relatives aux services utilisés avant toute distribution.

## Modifier le client amont

Les modifications de z4 Anime vivent dans `desktop/patches/nartya-projecteur.patch`, appliqué par `prepare.mjs` sur la révision amont figée. Pour corriger le client :

```bash
node desktop/prepare.mjs        # crée desktop/upstream (une seule fois)
# modifiez les fichiers dans desktop/upstream, puis lancez les tests
cd desktop/upstream && npm run test:unit
cd ../..
node desktop/export-patch.mjs   # régénère le patch (sans icônes ni binaires générés)
```

Pour repartir de zéro, supprimez `desktop/upstream` avant `prepare.mjs`. Les icônes et écrans de démarrage sont régénérés par `render-icons.mjs` à chaque préparation.

## Android

Le workflow **z4 Anime Android** construit une APK signée pour ARM64 et ARMv7, avec le cœur Rust. La clé de signature doit être fournie par les secrets GitHub `Z4_ANDROID_KEYSTORE_BASE64`, `Z4_ANDROID_STORE_PASSWORD`, `Z4_ANDROID_KEY_ALIAS` et `Z4_ANDROID_KEY_PASSWORD`. **Sur `main`, la compilation échoue sans ces secrets** : une clé temporaire empêcherait les mises à jour de l’APK publiée. Hors `main` (branches de test), une clé temporaire est utilisée et l’APK ne peut pas servir de mise à jour. Une APK signée avec une autre clé exige une désinstallation préalable pour changer de version.

La clé API de catalogue facultative se règle dans les paramètres de l’application ou sur l’écran d’erreur des mangas. Elle est conservée dans le coffre sécurisé de l’appareil. Les appels du catalogue utilisent le client HTTP natif sur Windows et Android, avec le même délai, deux tentatives au plus sur les erreurs transitoires et un message précis selon la cause (réseau, 401, 403, 429, erreur serveur, catalogue vide).

## Déconnexion et profil

La déconnexion ne bloque plus : les appels réseau sont bornés à 6 secondes et la session locale est retirée dans tous les cas. Elle reste limitée à cet appareil : les autres sessions ne sont pas révoquées. Chaque bloc du profil se charge dans un délai de 15 secondes avant d’afficher une erreur.
