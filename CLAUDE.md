# CLAUDE.md — conventions du projet « Texte distant »

Le plan de référence est [`PLAN.md`](PLAN.md). Travailler **jalon par jalon** (PLAN.md §20),
validation de l'utilisateur avant de passer au suivant. Poser la question avant toute décision qui
contredit le plan.

**Branches, commits et pull requests** : suivre [`CONTRIBUTING.md`](CONTRIBUTING.md) à la lettre —
`<type>/<jalon ou ticket>-<3-mots>`, `type(sujet) : <jalon ou ticket> : <4-5 mots>`, une PR par
fonctionnalité ou correction, titre et description montrés à l'utilisateur **avant** d'ouvrir la PR,
fusion en squash (PR empilées : commits de fusion, de bas en haut).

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
