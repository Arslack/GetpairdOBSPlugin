# CLAUDE.md — conventions du projet « Texte distant »

Le plan de référence est [`PLAN.md`](PLAN.md). Travailler **jalon par jalon** (PLAN.md §20),
validation de l'utilisateur avant de passer au suivant. Poser la question avant toute décision qui
contredit le plan.

## Git — branches, commits, pull requests

Détail et exemples : [`CONTRIBUTING.md`](CONTRIBUTING.md). À suivre à la lettre.

- **Jalon et ticket** : jalon en majuscule (`M4`) ; ticket = numéro d'issue GitHub (`12`).
- **Branche** : `<type>/<jalon ou ticket>-<description-en-3-mots>`, types `feature/` (nouvelle
  fonctionnalité), `bugfix/` (bug), `hotfix/` (bug sur la branche de production `main`), `refacto/`
  (remaniement). Ex. : `feature/M4-websocket-server-protocol`.
- **Commit** : `type(sujet-en-2-mots) : <jalon ou ticket> : <description en 4-5 mots>`, ex.
  `feat(color-rules) : M4 : lock default color rules`. Types : `feat`, `bugfix` (pas `fix`),
  `refacto` (pas `refactor` ; même comportement, moins de code ou renommage), `perf`, `style`
  (mise en forme seule), `docs`, `test`, `build`, `ci`, `chore`. Pas de liste à puces dans le corps.
- **Corrections de revue de PR** : commit `refacto/<jalon> : <description en 4-5 mots>` (toujours
  `refacto`, même pour un bug ou un message), sur la dernière branche de la pile de PR, puis un
  commentaire sur la PR pour prévenir le relecteur.
- **Langue** : noms de branche, commits, titre et description de PR en **anglais**.
- **Pull request** : une par fonctionnalité ou correction ; titre au format d'un commit ; **montrer
  le titre et la description à l'utilisateur avant de l'ouvrir** ; description courte en un seul
  paragraphe, sans sections « Changes » ni « To check ».
- **Contrôle** : le job CI `conventions` (`scripts/check-conventions.js`) vérifie branche, titre de
  PR et commits ; le lancer en local avant de pousser (commande dans `CONTRIBUTING.md`).
- **Fusion** : squash de préférence. PR empilées : commits de fusion, de bas en haut.
- **Après fusion** : supprimer les branches devenues inutiles (le proxy de session peut refuser la
  suppression distante : le signaler à l'utilisateur).

Point en suspens (à revoir avec l'utilisateur) : « API `merge-async` » pour les PR empilées, endpoint
à identifier ; en attendant, `PUT /pulls/{n}/merge` avec `merge_method` `squash` ou `merge`.

## Langues

- Code, identifiants, commentaires, messages de commit : **anglais**.
- Interface (dock, plugin OBS), messages d'erreur destinés à l'utilisateur, documentation : **français et anglais**.
  - Tout texte affiché va dans `packages/shared/src/i18n/fr.ts` **et** `en.ts` (mêmes clés, imposées par le
    type `Messages`) et se lit par `msg.…` ; jamais de chaîne d'interface en dur dans la logique.
  - Textes des profils de jeu : `{ "fr": "…", "en": "…" }` quand ils diffèrent.
  - Textes du plugin OBS : `obs-plugin/data/locale/fr-FR.ini` **et** `en-US.ini` (mêmes clés, vérifiées par
    `scripts/plugin-locales.test.js`), lus par `obs_module_text` / `uiText`.
  - Toute page de `docs/` a sa traduction dans `docs/en/` (et `README.md` ↔ `README.en.md`) : les mettre
    à jour ensemble.

## Structure

- `packages/shared` — modèles, protocole WS, schémas zod (`@texte-distant/shared`).
- `packages/server` — serveur Fastify, providers, poller, résolveur, stockage.
- `packages/dock` — dock web **Angular** (standalone, signals, `OnPush`, préfixe de sélecteur `td-`).
- `obs-plugin` — plugin OBS C++17 (obs-plugintemplate, Qt 6, IXWebSocket) ; logique testable dans `src/core`
  (tests : `cmake -S obs-plugin/tests -B build_tests`), formatage `clang-format` (`.clang-format` d'OBS).
- `packaging/` — livraison du serveur (`build-server.js` : bundle esbuild + Node SEA ; Inno Setup ; `.deb`) et
  installateur Windows du plugin OBS (`windows/texte-distant-obs-plugin.iss`),
  publiée par `.github/workflows/release.yml` sur un tag `vX.Y.Z` (version : `scripts/release-version.js`).
- `profiles/`, `fixtures/`, `packaging/`, `docs/`, `obs-plugin/`, `legacy/` — voir le README de chaque dossier.

Les paquets internes exposent leurs sources via la condition d'export `source`
(utilisée par TypeScript, Vitest et le build Angular) : aucun build préalable n'est nécessaire
pour typer ou tester. Node à l'exécution utilise `dist/`.

## Commandes (racine)

```bash
pnpm install            # dépendances
pnpm check              # format:check + lint + typecheck + test + build (comme la CI)
pnpm test               # tests de tous les paquets
pnpm format             # Prettier
pnpm --filter @texte-distant/dock start   # dock en mode dev (ng serve)
node packaging/build-server.js            # paquets du serveur (après pnpm build), voir packaging/README.md
```

## Règles de code

- TypeScript `strict` + `noUncheckedIndexedAccess` ; pas de `any` (utiliser `unknown` + zod).
- Imports ESM avec extension `.js` dans `shared` et `server` (NodeNext).
- Fonctions pures pour la logique métier (normalisation, timer, résolveur) et tests Vitest exhaustifs.
- Fichiers de test : `*.test.ts` (shared/server), `*.spec.ts` (dock).

## Sécurité — à respecter strictement

- **Jamais** de cookie, jeton, URL d'overlay getpaird réelle ou fichier `.ini` dans le dépôt (seule exception :
  les fichiers de langue du plugin, `obs-plugin/data/locale/*.ini`).
- Fixtures (`fixtures/`) : uniquement des JSON **anonymisés**.
- Secrets jamais loggés ni renvoyés par l'API (masqués `••••`).
