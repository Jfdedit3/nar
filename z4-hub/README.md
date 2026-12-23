# z4 Hub

Gestionnaire Windows de z4 Anime. Le Hub ne propose actuellement que z4 Anime.

## Fonctionnement

- Détecte z4 Anime dans les entrées de désinstallation Windows et les emplacements NSIS usuels.
- Consulte les releases stables `z4-vX.Y.Z` de [Jfdedit3/nar](https://github.com/Jfdedit3/nar/releases).
- Télécharge l’installateur Windows et vérifie son SHA-256 avant de le lancer.
- Permet de lancer, installer, mettre à jour et désinstaller z4 Anime.
- Vérifie les versions au démarrage puis toutes les six heures. L’installation d’une mise à jour reste déclenchée par l’utilisateur.

Le SHA-256 vérifie la cohérence avec le fichier publié dans la même release. Il ne garantit pas l’identité de l’éditeur si le dépôt est compromis. Les installateurs peuvent être non signés et Windows peut afficher SmartScreen.

## Compiler sous Windows

Installer Rust stable, Node.js, les outils C++ Visual Studio et WebView2. Depuis `z4-hub`

```powershell
npx --yes @tauri-apps/cli@2 icon ui/logo.svg --output src-tauri/icons
cargo test --manifest-path src-tauri/Cargo.toml
npx --yes @tauri-apps/cli@2 build --bundles nsis
```

Le workflow **z4 Hub Windows** construit l’installateur NSIS et le conserve dans les artefacts GitHub Actions.

Les releases doivent contenir `z4-Anime-X.Y.Z-windows-setup.exe` et le fichier correspondant `.sha256`, au format produit par `sha256sum`. Les brouillons et préversions sont ignorés. Une installation non standard peut nécessiter une correction de son entrée Windows pour être détectée.
