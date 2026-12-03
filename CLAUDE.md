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
- **Pull request** : une par fonctionnalité ou correction ; **montrer le titre et la description à
  l'utilisateur avant de l'ouvrir** ; description courte en un seul paragraphe, sans sections
  « Changes » ni « To check ».
- **Fusion** : squash de préférence. PR empilées : commits de fusion, de bas en haut.
- **Après fusion** : supprimer les branches devenues inutiles (le proxy de session peut refuser la
  suppression distante : le signaler à l'utilisateur).

Choix par défaut, en attente de validation par l'utilisateur (les lui rappeler s'ils ne sont pas
tranchés) :

- descriptions de branche et de commit en anglais ;
- titre de PR au format d'un commit (il devient le message du squash) ;
- description de PR en français ;
- pas de contrôle automatique (CI ou hook) de la convention, seulement la règle écrite ;
- « API `merge-async` » pour les PR empilées : endpoint à identifier (l'API REST connue est
  `PUT /pulls/{n}/merge` avec `merge_method` `squash` ou `merge`).

## Langues

- Code, identifiants, commentaires, messages de commit : **anglais**.
- Interface (dock, plugin OBS), messages d'erreur destinés à l'utilisateur, documentation : **français et anglais**.
  - Tout texte affiché va dans `packages/shared/src/i18n/fr.ts` **et** `en.ts` (mêmes clés, imposées par le
    type `Messages`) et se lit par `msg.…` ; jamais de chaîne d'interface en dur dans la logique.
  - Textes des profils de jeu : `{ "fr": "…", "en": "…" }` quand ils diffèrent.
  - Toute page de `docs/` a sa traduction dans `docs/en/` (et `README.md` ↔ `README.en.md`) : les mettre
    à jour ensemble.

## Structure

- `packages/shared` — modèles, protocole WS, schémas zod (`@texte-distant/shared`).
- `packages/server` — serveur Fastify, providers, poller, résolveur, stockage.
- `packages/dock` — dock web **Angular** (standalone, signals, `OnPush`, préfixe de sélecteur `td-`).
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
```

## Règles de code

- TypeScript `strict` + `noUncheckedIndexedAccess` ; pas de `any` (utiliser `unknown` + zod).
- Imports ESM avec extension `.js` dans `shared` et `server` (NodeNext).
- Fonctions pures pour la logique métier (normalisation, timer, résolveur) et tests Vitest exhaustifs.
- Fichiers de test : `*.test.ts` (shared/server), `*.spec.ts` (dock).

## Sécurité — à respecter strictement

- **Jamais** de cookie, jeton, URL d'overlay getpaird réelle ou fichier `.ini` dans le dépôt.
- Fixtures (`fixtures/`) : uniquement des JSON **anonymisés**.
- Secrets jamais loggés ni renvoyés par l'API (masqués `••••`).
