# Architecture

🇬🇧 [English version](en/ARCHITECTURE.md)

Vue d'ensemble du code de « Texte distant » : qui fait quoi, comment les données circulent,
et où regarder pour modifier quelque chose. Les détails de chaque partie sont dans les autres
documents de ce dossier (voir [`README.md`](README.md)). Le plan de référence est
[`PLAN.md`](../PLAN.md).

> État : V1 terminée (jalons M0 à M9). Le serveur HTTP/WebSocket tourne (voir [`PROTOCOL.md`](PROTOCOL.md)),
> sert le dock web (voir [`DOCK.md`](DOCK.md)), alimente le plugin OBS (voir [`PLUGIN.md`](PLUGIN.md))
> et s'installe depuis les Releases (voir [`INSTALL.md`](INSTALL.md), §8 ci-dessous).
> La sortie `.txt` prévue en M6 est abandonnée : les textes passent uniquement par le plugin
> (passage depuis l'ancien script : [`MIGRATION.md`](MIGRATION.md)).

## 1. Vue d'ensemble

```
 getpaird (overlay JSON)
        │  HTTP, cookie de session
        ▼
 ┌─ packages/server ──────────────────────────────────────────────────────────────────┐
 │                                                                                    │
 │  Provider getpaird ──► Poller ──► SourceManager ──────► StationManager             │
 │  (lecture + normalisation)  (1 boucle    │  snapshot,     │  pour chaque poste :     │
 │                             par Source)  │  état, timer   │  slots → match suivi     │
 │                                          │  (événements)  │  catalogue de champs     │
 │                         BrowserLogin ◄───┘                │  extraction → résolveur  │
 │                         (Chrome/Edge)                     ▼                          │
 │                                              valeurs qui changent (événement)        │
 │                                                           │                          │
 │  Stockage : config.json · secrets.json (chiffré) · state.json · server.env           │
 │             profiles/*.json                                                          │
 └───────────────────────────────────────────────────────────┼──────────────────────────┘
                                                             ▼
                      http/ : API REST (/api) + WebSocket (/ws) · commande `cli`
                    dock Angular (/dock)  ·  plugin OBS (obs-plugin/)
```

Principes :

- **Le serveur est la seule source de vérité.** Le dock et le plugin ne font qu'afficher et
  envoyer des réglages.
- **Une seule boucle d'interrogation par Source**, partagée par tous les postes qui la lisent.
- **Seules les valeurs qui changent** sont émises.
- **Logique métier en fonctions pures** (normalisation, timer, extraction, résolveur), testées
  sans réseau ni horloge ; les classes « manager » ne font que l'orchestration.

## 2. Les paquets

| Paquet                                      | Rôle                                                                                                       | Dépend de   |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------- |
| `packages/shared` (`@texte-distant/shared`) | Types et schémas zod communs, codes d'erreur, textes français et anglais, calcul du timer, choix du profil | zod         |
| `packages/server` (`@texte-distant/server`) | Toute la logique : providers, interrogation, stockage, postes, résolveur, commande `cli`                   | shared, zod |
| `packages/dock` (`@texte-distant/dock`)     | Dock web Angular servi sur `/dock/` : voir [`DOCK.md`](DOCK.md)                                            | shared      |

Les paquets s'importent par leur nom (`import … from '@texte-distant/shared'`). La condition
d'export `source` fait pointer ces imports vers les fichiers `.ts` : TypeScript, Vitest, `tsx`
(commande `cli`) et le build Angular n'ont pas besoin d'un build préalable de `shared`.

### `packages/shared/src`

| Fichier                    | Contenu                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `models.ts`                | `TournamentSnapshot`, `Pairing`, `MatchPlayer`, `Standing` : le modèle commun à tous les sites                     |
| `sources.ts`               | `Source` (site + configuration + intervalles), `SourceState`, `SourceStatus`                                       |
| `stations.ts`              | `Station` (poste), `Slot`, `SlotTarget` (featured 1/2/3 ou table), modèles de ligne par défaut                     |
| `fields.ts`                | `FieldConfig` (mode, valeurs manuelle et par défaut, secours), `FieldValue` (texte + origine), noms de champs      |
| `profiles.ts`              | `GameProfile`, `selectProfile()` (profil d'après le jeu), `counterDefault()` (défaut selon le format)              |
| `timer.ts`                 | `computeRoundTimer()`, `formatDuration()` (`mm:ss`), `isRoundRunning()`                                            |
| `errors.ts`                | Codes d'erreur des providers (`AUTH_REJECTED`, `TIMEOUT`, `HTTP_429`…)                                             |
| `i18n/fr.ts`, `i18n/en.ts` | **Tous** les textes en français et en anglais (erreurs, `cli`, libellés), mêmes clés                               |
| `i18n/index.ts`            | Langue courante (`setLanguage`, `msg`), détection (`detectLanguage`), textes traduisibles des profils (`localize`) |
| `index.ts`                 | `PROTOCOL_VERSION` et ré-export de tout ce qui précède                                                             |

Chaque type est défini par un schéma zod (`fooSchema`) et son type TypeScript en est déduit
(`z.infer`) : les fichiers JSON chargés et les messages reçus du dock et du plugin sont validés
avec ces mêmes schémas.

### `packages/server/src`

| Dossier / fichier             | Rôle                                                                                                                                                                                                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `providers/types.ts`          | Contrat d'un provider : `ProviderDefinition`, `ProviderInstance`, `ProviderError`, `ProviderDeps`                                                                                                                                                                                    |
| `providers/registry.ts`       | Registre des providers ; valide la configuration avant de créer une instance                                                                                                                                                                                                         |
| `providers/getpaird/`         | `provider.ts` (requête HTTP, erreurs, mode rejeu), `normalize.ts` (JSON → `TournamentSnapshot`, pur), `cookies.ts` (saisie du cookie, cookie jar)                                                                                                                                    |
| `sources/poller.ts`           | Boucle d'interrogation d'**une** Source : rythme adaptatif, backoff, `Retry-After`, état `OK`/`DEGRADED`/`DOWN`                                                                                                                                                                      |
| `sources/source-manager.ts`   | Crée/modifie/supprime les Sources, lance un `Poller` par Source active, recalcule les timers chaque seconde, enregistre les cookies renouvelés, déclenche la reconnexion navigateur                                                                                                  |
| `browser/`                    | Connexion à getpaird par une fenêtre Chrome/Edge : `find-browser.ts` (trouver l'exécutable), `launcher.ts` (lancer avec un profil dédié), `cdp.ts` (protocole DevTools pour lire les cookies), `login.ts` (connexion visible ou silencieuse)                                         |
| `profiles/loader.ts`          | Charge et valide `profiles/*.json`                                                                                                                                                                                                                                                   |
| `stations/station-manager.ts` | Postes et slots : suit le match de chaque slot, calcule toutes les valeurs à chaque événement de Source, émet les changements et les demandes de saisie                                                                                                                              |
| `fields/catalog.ts`           | Liste des champs d'un poste et décodage d'un identifiant (`slot.A.p1.life` → slot, joueur, champ)                                                                                                                                                                                    |
| `fields/extract.ts`           | Lit la valeur brute d'un champ dans le snapshot, rend les modèles de ligne, lit `raw:<chemin>` (pur)                                                                                                                                                                                 |
| `fields/resolve.ts`           | **Résolveur** : héritage des réglages puis choix de la valeur affichée et de son origine (pur)                                                                                                                                                                                       |
| `storage/`                    | `data-dir.ts` (dossier de données), `settings-file.ts` (`server.env`), `files.ts` (écriture atomique, file d'écriture), `config-store.ts`, `secret-store.ts` (AES-256-GCM), `state-store.ts` (dernières valeurs)                                                                     |
| `cli/`                        | Commandes en ligne de commande : `main.ts` (Sources), `stations.ts` (postes, slots, champs), `inspect.ts` (tester une URL ou un JSON)                                                                                                                                                |
| `language.ts`                 | Choix de la langue au démarrage (`TEXTE_DISTANT_LANG`, sinon langue du système)                                                                                                                                                                                                      |
| `updates.ts`                  | Recherche d'une nouvelle version dans les Releases GitHub (au démarrage puis deux fois par jour), montrée par `GET /api/version`                                                                                                                                                     |
| `app-files.ts`                | Version et dossiers du dock et des profils : dans le dépôt, ou à côté du programme une fois empaqueté                                                                                                                                                                                |
| `http/`                       | `app.ts` (Fastify), `api.ts` (routes REST), `ws-hub.ts` (WebSocket : `hello`, envoi des changements, ping), `dock-auth.ts` (mot de passe du dock), `dock-files.ts` (fichiers du dock), `settings.ts` (adresse, port), `errors.ts` (erreurs JSON) ; voir [`PROTOCOL.md`](PROTOCOL.md) |
| `index.ts`                    | Point d'entrée du serveur : lit `server.env`, ouvre le stockage, démarre les managers puis écoute (`127.0.0.1:8787` par défaut)                                                                                                                                                      |

## 3. Le parcours d'une valeur

Exemple : afficher les points de vie du joueur 1 de la table 12 (`slot.A.p1.life`).

1. **Interrogation** — le `Poller` de la Source appelle `GetpairdInstance.fetch()` toutes les 0,5 s
   pendant une ronde (5 s sinon). Le provider envoie la requête avec le cookie du cookie jar,
   détecte les erreurs (401/403, redirection vers `/login`, réponse non JSON, délai…) et lève une
   `ProviderError` avec un code et un message dans la langue choisie.
2. **Normalisation** — `normalizeGetpaird()` transforme la réponse en `TournamentSnapshot` :
   les points de vie de `life["pairing:<id>"]` deviennent `p1.counters.life`. Une valeur absente
   ou mal typée devient vide au lieu de faire échouer toute la réponse ; le JSON d'origine reste
   dans `snapshot.raw`.
3. **Diffusion interne** — le `SourceManager` garde le dernier snapshot et émet `snapshot`.
   Chaque seconde il recalcule le timer (`computeRoundTimer`) et émet `timer`, même sans nouvelle
   réponse. Les changements d'état de la Source émettent `state`.
4. **Suivi du match** — le `StationManager` reçoit l'événement, retrouve pour chaque poste de cette
   Source le match suivi par chaque slot (`findSlotPairing` : featured 1/2/3 ou numéro de table)
   et gère les nouvelles rondes (garder la table ou demander un choix).
5. **Extraction** — `extractValue('slot.A.p1.life', ctx)` lit `17` dans le snapshot
   (ou `null` si la donnée manque).
6. **Résolution** — `effectiveConfig()` combine le préréglage du profil (`p1.life`), le réglage du
   poste et celui du slot ; `resolveField()` choisit le texte affiché selon le mode, l'état de la
   Source, le verrou « à l'antenne » et la dernière valeur, et lui donne une origine
   (`api`, `manual`, `last_known`…).
7. **Émission** — seules les valeurs dont le texte ou l'origine a changé sont émises
   (événement `values`). Les dernières valeurs sont écrites dans `state.json` (au plus toutes les 5 s).
8. **Affichage** — elles partent par WebSocket vers le dock et le plugin OBS, dont chaque source
   « Texte distant » affiche un champ (`cli fields` les imprime aussi).

## 4. Choix de conception

### Injection des dépendances

Tout ce qui touche au monde extérieur est passé en paramètre (`deps`) : `fetch`, lecture de
fichier, horloge (`now`), lanceur de navigateur, stores. Les tests remplacent ces dépendances par
des versions factices : aucun test ne fait d'appel réseau, n'ouvre de navigateur ni n'attend
réellement.

### Événements

`SourceManager` et `StationManager` héritent d'`EventEmitter` typé. Le `WsHub` (`http/ws-hub.ts`)
s'abonne à ces événements et les transmet par WebSocket :

| Émetteur         | Événements                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SourceManager`  | `sources` (liste modifiée), `snapshot`, `state`, `timer`, `login`                                                                                |
| `StationManager` | `stations`, `values` (uniquement les changements), `prompt` (saisie demandée), `promptClosed` (demande close), `slots`, `token` (jeton régénéré) |

### Robustesse

- Le poller n'envoie jamais deux requêtes en même temps pour une Source ; il ralentit après des
  erreurs (1 s, 2 s, 4 s, puis 5 s) et respecte `Retry-After`.
- Un site en panne n'efface rien : le timer continue, les champs suivent leur règle de secours
  (par défaut garder la dernière valeur).
- Fichiers écrits de façon **atomique** (fichier temporaire puis renommage) et les écritures d'un
  même fichier passent par une file (`SerialQueue`) pour ne jamais se chevaucher.
- `state.json` illisible → simple avertissement, les valeurs sont reconstruites depuis le site.

### Sécurité

- Les champs secrets d'un provider (`secretFields`, ex. le cookie getpaird) sont séparés
  automatiquement de la configuration : `config.json` n'en contient aucun, ils vont dans
  `secrets.json` chiffré (AES-256-GCM, clé `secret.key` générée au premier lancement, droits 600
  sous Linux). Les jetons des postes y sont aussi.
- La connexion navigateur utilise un **profil dédié par Source** (`browser-profiles/<source>/`),
  jamais le profil personnel de l'utilisateur.
- Aucun secret n'est loggé ; le cookie se passe à la `cli` par variable d'environnement, jamais en
  argument.

### Langues

Le code et les commentaires sont en anglais. Tous les textes vus par l'utilisateur existent en
**français** (`packages/shared/src/i18n/fr.ts`, langue de référence) et en **anglais** (`en.ts`) :
le type `Messages` oblige les deux fichiers à avoir les mêmes clés, et un test le vérifie.

- Le code lit les textes par `msg` (`msg.cli.removed`, `msg.provider.timeout(site, 15)`), qui suit
  la langue courante choisie au démarrage (`setLanguage`). Les messages d'erreur des schémas zod
  sont aussi calculés à l'usage (`{ error: () => msg.… }`).
- Les profils de jeu peuvent donner un texte par langue (`{ "fr": "points de vie", "en": "life" }`),
  lu avec `localize()`.
- Les modèles de ligne par défaut dépendent de la langue (`DEFAULT_TEMPLATES.fr` / `.en`) ; un
  poste n'enregistre que les modèles qu'on a modifiés (`templatesFor()` complète le reste).
- Le dock parle la langue choisie dans ses Paramètres, sinon celle du navigateur ; il demande au
  serveur les libellés dans cette langue (`?lang=`).
- La documentation existe dans les deux langues : `docs/` (français) et `docs/en/` (anglais).

Ajouter une langue : un fichier `i18n/<code>.ts` typé `Messages`, l'ajouter à `LANGUAGES` et
`MESSAGES` (`i18n/index.ts`) et à `DEFAULT_TEMPLATES`, puis une clé `<code>` aux textes traduits
des profils.

## 5. Extensibilité

| Ajouter…             | Où                                                                                                                                      | Guide                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| un site de pairing   | `packages/server/src/providers/<site>/` + `registry.ts`                                                                                 | [`PROVIDERS.md`](PROVIDERS.md) |
| un jeu (TCG)         | un fichier `profiles/<jeu>.json`                                                                                                        | [`PROFILES.md`](PROFILES.md)   |
| un champ             | `packages/shared/src/fields.ts` (nom), `fields/catalog.ts` (catalogue), `fields/extract.ts` (lecture), libellés dans `fr.ts` et `en.ts` | [`FIELDS.md`](FIELDS.md)       |
| un texte d'interface | `packages/shared/src/i18n/fr.ts` **et** `en.ts`                                                                                         | —                              |

Tout champ du JSON getpaird non prévu reste accessible sans code via `raw:<chemin>`.

## 6. Tests et qualité

- **Vitest** : fichiers `*.test.ts` à côté du code (`shared`, `server`), `*.spec.ts` pour le dock.
  Les fonctions pures (normalisation, timer, extraction, résolveur, profils) sont testées de
  façon exhaustive ; les managers avec des dépendances factices et une horloge simulée.
- **Fixtures** : réponses getpaird anonymisées dans `fixtures/getpaird/`, aussi utilisables en
  mode rejeu (`cli add "Répétition" fixtures/getpaird/round-active-life.json`).
- **Non couvert automatiquement** : la connexion par le vrai navigateur → checklist manuelle dans
  [`SOURCES.md`](SOURCES.md).
- `pnpm check` (format, lint, types, tests, build) est lancé par la CI GitHub Actions sur chaque
  pull request ; `obs-plugin.yml` construit le plugin, `release.yml` les paquets du serveur
  (Windows et Linux, chaque forme est lancée avec `--version`) et publie la Release sur un tag.
- **Non couvert automatiquement** : l'installateur Windows et le service systemd installés pour de
  vrai → checklist dans [`INSTALL.md`](INSTALL.md#6-vérification-manuelle).

## 7. Plugin OBS

Code dans [`obs-plugin/`](../obs-plugin/), mode d'emploi dans [`PLUGIN.md`](PLUGIN.md).

| Fichier (`obs-plugin/src/`) | Rôle                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `core/`                     | logique sans OBS (adresse, messages du protocole, valeurs, versions), testée dans `tests/`   |
| `connection.*`              | la connexion WebSocket unique de l'OBS : hello, valeurs, liste des champs, refus définitifs  |
| `remote-text-source.*`      | source `remote_text` : enveloppe `text_gdiplus_v3` (Windows) ou `text_ft2_source_v2` (Linux) |
| `settings-dialog.*`         | menu **Outils → Texte distant…** (Qt)                                                        |
| `browser-dock.*`            | dock du serveur dans OBS par le panneau navigateur d'obs-browser                             |
| `update-check.*`            | dernière Release GitHub au démarrage d'OBS                                                   |
| `plugin-main.cpp`           | chargement du module, menu, événements d'OBS                                                 |

Le fil réseau ne touche jamais aux sources OBS : il range les valeurs dans un `FieldStore`
(verrou + compteur de version) ; chaque source compare le compteur dans `video_tick` et ne met à
jour sa source texte que si son texte a changé. Aucune exception ne sort du fil réseau.

**Bibliothèque WebSocket : [IXWebSocket](https://github.com/machinezone/IXWebSocket)** (BSD-3).
Qt WebSockets n'est pas fourni avec OBS (ni dans obs-deps sous Windows, ni par le PPA) ;
websocketpp demande asio et n'est plus maintenu. IXWebSocket se compile avec le plugin
(`FetchContent`, sans dépendance hors TLS), gère la reconnexion avec délai croissant et fournit
aussi le client HTTP de la vérification de mise à jour. TLS : mbedTLS d'obs-deps sous Windows
(certificats du magasin Windows), OpenSSL du système sous Linux. JSON :
[nlohmann/json](https://github.com/nlohmann/json) (MIT).

Écarts au plan (§16) : le plugin reçoit toutes les valeurs du poste (`subscribe: "all"`, quelques
dizaines de champs) plutôt que celles des seules sources existantes, et n'a pas de repli en
interrogation HTTP : la reconnexion WebSocket garde les dernières valeurs.

## 8. Livraison du serveur

`packaging/build-server.js` regroupe le serveur et ses dépendances (Fastify, zod, `shared`) en un
seul fichier CommonJS avec esbuild, puis en fait deux formes :

- **Runtime Node embarqué** (`release/server/app`) : `node(.exe)` + `texte-distant.cjs` + `dock/`
  - `profiles/`. C'est le contenu de l'installateur Windows (Inno Setup,
    `packaging/windows/texte-distant.iss`) et du `.deb` (`packaging/linux/`, service systemd
    utilisateur).
- **Exécutable unique** (`release/server/portable`) : le binaire Node avec le bundle injecté
  ([single executable application](https://nodejs.org/api/single-executable-applications.html)),
  pour les archives portables.

Le bundle reçoit sa version et son dossier par une bannière esbuild (`TEXTE_DISTANT_BUNDLE`) ;
`app-files.ts` en déduit les dossiers `dock/` et `profiles/`. Il n'y a pas de module natif : le
même script sert sous Windows et sous Linux, chacun sur son système (CI `release.yml`).

Un tag `vX.Y.Z` lance `release.yml` : vérification des versions et du CHANGELOG
(`scripts/release-version.js`), paquets du serveur, plugin (`obs-plugin.yml` réutilisé), puis
publication de la Release. Le serveur (`updates.ts`) et le plugin lisent la dernière Release pour
proposer la mise à jour. Les Releases ne sont jamais remplacées (`gh release create` refuse un tag
déjà publié) : chacune garde ses paquets pour un retour arrière, et `config-store.ts` garde une
copie de `config.json` avant de le migrer (`config.vN.json`).

Les raccourcis du dock ne contiennent pas de port : `texte-distant --open-dock` (`open-dock.ts`)
lit les réglages et ouvre `http://127.0.0.1:<port>/dock/`. Le port s'écrit dans `server.env` par
l'installateur Windows ou par le dock (`GET`/`PUT /api/settings/server`).

Le plugin OBS a son installateur Windows (`packaging/windows/texte-distant-obs-plugin.iss`),
séparé de celui du serveur : il écrit dans `C:\ProgramData\obs-studio\plugins`, donc avec les
droits d'administrateur, alors que le serveur s'installe sans. Le job Windows de `obs-plugin.yml`
le construit après `cmake --install`.

Écarts au plan (§17) : pas d'image Docker ni de mode `online` en V1 (reportés en V2) ; le
`.deb` installe un service **utilisateur** (la fenêtre de connexion à getpaird doit s'ouvrir sur
le bureau) avec les données dans `~/.local/share/texte-distant`.

## 9. À venir

| Jalon | Ajout dans l'architecture                                            |
| ----- | -------------------------------------------------------------------- |
| V2    | Mode en ligne (comptes, HTTPS), image Docker, mise à jour en un clic |
