# z4 Anime

Client Windows adapté du client public Nartya Anime (licence ISC). Le script récupère une révision précise et applique les modifications z4 Anime.

Le Hub, son ouverture et ses fenêtres promotionnelles ont été retirés. Les écrans communautaires et les annonces du client amont ne sont plus proposés sur le bureau. Le catalogue, les épisodes, les mangas, le lecteur et la synchronisation du compte utilisent encore les services Nartya. La connexion Discord passe par Supabase et le compte Nartya. Une clé nk_ seule ne donne pas accès à la lecture.

## Anime4K

Dans les réglages du lecteur, activez Anime4K et choisissez un mode adapté à la source. La sortie vise une image UHD jusqu’à 3840 × 2160 en conservant les proportions. Le traitement ajoute une accentuation des contours, une légère saturation et du contraste. La présentation vise au maximum 60 Hz et répète les images entre les frames source. Aucune interpolation de mouvement n’est effectuée. La fluidité dépend du GPU, du pilote, de WebGPU et de l’écran. En cas d’échec GPU, le lecteur revient à la vidéo normale.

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

## Android

Le workflow **z4 Anime Android** construit une APK signée pour ARM64 et ARMv7, avec le cœur Rust. La clé de signature peut être fournie par les secrets GitHub `Z4_ANDROID_KEYSTORE_BASE64`, `Z4_ANDROID_STORE_PASSWORD`, `Z4_ANDROID_KEY_ALIAS` et `Z4_ANDROID_KEY_PASSWORD`. Sans ces secrets, une clé temporaire est générée à chaque compilation. Une APK signée avec une autre clé exige une désinstallation préalable pour changer de version.

La clé API de catalogue facultative se règle dans les paramètres de l’application ou sur l’écran d’erreur des mangas. Elle est conservée localement. Les appels du catalogue utilisent le client HTTP natif sur Windows et Android.
