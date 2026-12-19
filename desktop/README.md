# Projecteur Desktop

Cette version de bureau adapte le client Nartya Anime public. Le code historique Electron reste à la racine du dépôt. Le script récupère une révision précise du client amont et applique les modifications Projecteur.

Le lecteur et la connexion au compte Nartya proviennent du client amont. La connexion Discord se fait via Supabase dans le navigateur. Les sessions et téléchargements locaux de Projecteur utilisent un dossier séparé. Les films et séries généralistes ne sont pas fournis par ce catalogue anime.

## Windows

Prérequis de compilation Git, Node.js 22, Rust stable et outils de compilation C++ Visual Studio.

```powershell
node desktop/prepare.mjs
Set-Location desktop/upstream
Copy-Item .env.example .env
npm ci
npm run tauri:bundle
```

Le script amont dépose l’installateur dans `release/tauri`. Son nom peut encore commencer par Nartya. Le workflow **Projecteur Desktop Windows** fournit l’artefact avec un nom Projecteur.

Ouvrez Projecteur, connectez-vous à votre compte Nartya avec Discord, puis sélectionnez un épisode. L’accès dépend des droits du compte et de la disponibilité des services Nartya. Une clé nk_ seule ne suffit pas à la lecture.

La clé publique Supabase vient du fichier `.env.example` amont. Ne publiez aucun jeton de session. Le dépôt amont est sous licence ISC, conservée dans `desktop/upstream/LICENSE`.

Les autorisations d’une distribution publique et l’utilisation des services Nartya doivent être vérifiées auprès de NartyaTeam.
