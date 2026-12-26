# PLAN.md — Texte distant pour OBS (pairing de tournois TCG)

> Plan de projet destiné à Claude Code. Il décrit **quoi** construire et **dans quel ordre**.
> Travaille jalon par jalon (section 20), fais valider chaque jalon avant de passer au suivant,
> et pose la question avant toute décision qui contredit ce plan.

---

## 1. Contexte

Aujourd'hui, un script PowerShell (`getpaird_to_txt.ps1`, voir `legacy/`) interroge en boucle l'API « overlay » de **getpaird** (pairing de tournois) et écrit chaque donnée dans un fichier `.txt` lu par des sources texte OBS.

Limites actuelles : Windows uniquement, un fichier par valeur, un script par poste, pas d'interface, pas de saisie manuelle, pas de gestion propre des pannes, un seul site supporté.

## 2. Objectif

Un système composé de :

1. **Un serveur Node.js / TypeScript** qui interroge les API (getpaird en V1, d'autres sites plus tard), normalise les données, applique les réglages par champ et diffuse les valeurs en temps réel.
2. **Un dock web** (affiché dans OBS ou dans n'importe quel navigateur) pour piloter : choix des tables par slot, modification manuelle, valeurs par défaut, préréglages, état de l'API.
3. **Un plugin OBS natif en C++** (Windows + Linux) qui ajoute une source **« Texte distant »** : une source texte OBS normale dont le contenu vient du serveur.

Contraintes :
- **Plusieurs postes OBS**, chacun avec **ses propres slots** (tables filmées). Un poste peut être piloté depuis un autre appareil.
- Serveur **en local** (LAN) **ou en ligne**.
- Postes OBS sous **Windows** et **Linux (Debian/Ubuntu, OBS installé via PPA / paquet)**.
- Installation simple, mises à jour faciles, documentation `README.md`.
- Architecture extensible : **providers** (autres sites d'API) et **profils de jeu** (autres TCG). V1 = getpaird + **Magic: The Gathering**.

## 3. Décisions techniques

| Sujet | Choix |
|---|---|
| Serveur | Node.js LTS (≥ 22), TypeScript strict, **Fastify** + `@fastify/websocket`, validation **zod** |
| Dock web | **Angular** (composants standalone, signals, builder esbuild) + TypeScript, servi par le serveur sur `/dock` |
| Types partagés | paquet `shared` (modèles, protocole WS, schémas zod) |
| Monorepo | **pnpm workspaces** |
| Stockage | fichiers JSON dans un dossier de données (écriture atomique : fichier temporaire + rename). Pas de base de données en V1 |
| Secrets (cookies, clés API) | fichier `secrets.json` séparé, chiffré (AES-256-GCM, clé locale générée au premier lancement), droits 600 sous Linux. Jamais loggés. Trousseau du système : plus tard, si besoin (#21) |
| Plugin OBS | C++17, base **`obs-plugintemplate`** officiel, Qt 6, libobs, OBS ≥ 30 |
| Livraison serveur | bundle esbuild → exécutable unique (Node SEA, archives portables) **et** runtime Node embarqué (installateur Windows Inno Setup, `.deb` + service systemd utilisateur) ; image Docker pour le mode en ligne en V2 (voir §17) |
| Livraison plugin | archive Windows et `.deb` produits par la CI du template, publiés dans la même Release que le serveur ; installateur Windows en M9 |
| CI/CD | GitHub Actions : lint, tests, build, Releases GitHub sur tag `vX.Y.Z` |
| Langue | code, identifiants et commentaires en **anglais** ; interface et docs en **français et anglais** (langue choisie par réglage ou langue du système, français par défaut) |

## 4. Architecture

```
 getpaird API ─┐                        ┌──────────── Serveur Node/TS ─────────────┐
 (autres API) ─┼──► Provider (adapter) ─► Snapshot normalisé ─► Résolveur de champs │
               │     (1 boucle de polling      (modèles)          (profil de jeu,    │
               │      par Source, partagée                         modes, défauts,   │
               │      par tous les postes)                         slots, verrou)    │
               │                                                        │            │
               │                     REST /api  ◄──── Dock web (Angular)◄┤            │
               │                     WS   /ws   ────► diff de valeurs ──┤            │
               └────────────────────────────────────────────────────────┴────────────┘
                                         ▲ WS (sortant depuis les postes)
                    ┌────────────────────┼────────────────────┐
              OBS poste 1          OBS poste 2           Navigateur
           plugin "Texte distant" plugin "Texte distant"  (dock web)
```

Principes :
- **Une seule boucle d'interrogation par Source**, au rythme réglable (0,25 s à quelques secondes). Le serveur pousse **uniquement les valeurs qui changent** à tous les clients abonnés.
- Le serveur est la **source de vérité unique** : une correction faite dans un dock est visible partout immédiatement.
- Le plugin ne fait **que de l'affichage**. Toute la logique est dans le serveur.

## 5. Structure du dépôt

```
/
├─ PLAN.md                 (ce fichier)
├─ CLAUDE.md               (conventions pour Claude Code, à créer au jalon M0)
├─ README.md               (doc utilisateur)
├─ CHANGELOG.md
├─ package.json / pnpm-workspace.yaml / tsconfig.base.json
├─ packages/
│  ├─ shared/              modèles, protocole WS, schémas zod, catalogue de champs
│  ├─ server/              Fastify, providers, poller, résolveur, stockage, sortie txt
│  │  └─ src/providers/getpaird/
│  └─ dock/                application Angular
├─ profiles/               profils de jeu (mtg.json en V1)
├─ obs-plugin/             plugin C++ (issu de obs-plugintemplate)
├─ fixtures/               JSON getpaird anonymisés pour les tests et le mode rejeu
├─ packaging/              build-server.js (bundle, SEA), Inno Setup, .deb + systemd (Docker en V2)
├─ docs/                   ARCHITECTURE.md, PROVIDERS.md, PROFILES.md, PROTOCOL.md
└─ legacy/                 getpaird_to_txt.ps1 (référence de comportement, SANS le .ini)
```

`.gitignore` doit exclure : `*.ini`, `data/`, `secrets*.json`, `*.cookie`, `node_modules/`, builds.
**Aucun cookie, aucune URL d'overlay réelle ne doit être commité** (fixtures anonymisées uniquement).

## 6. Le provider getpaird (référence : `legacy/getpaird_to_txt.ps1`)

### 6.1 Format de la réponse (URL `https://getpaird.io/overlay/<token>/data`)

| Clé | Contenu |
|---|---|
| `tournament` | `name`, `game`, `format`, `status`, `twitch_channel` |
| `round` | `round_number`, `display_label`, `status`, `timer_ends_at` (date ISO), `timer_paused_remaining` (secondes, si en pause) |
| `featured_slots` | objet `"1"`, `"2"`, `"3"` → un pairing (ou absent / null) |
| `pairings[]` | `id`, `table`, `p1`, `p2`, `p1_id`, `p2_id`, `p1_username`, `p2_username`, `p1_score`, `p2_score`, `draws`, `status`, `bye`, `p1_record`, `p2_record`, `p1_archetype`, `p2_archetype` |
| `standings[]` | `rank`, `name`, `record`, `match_points` |
| `life` | `{ "pairing:<id>": { players: [ { registration_id, life, poison } ] } }` ou `[]` si non suivi. Le joueur est associé via `registration_id` == `p1_id` / `p2_id` |
| autres | `mode`, `config`, … (à exposer via le champ générique « chemin JSON ») |

⚠️ À vérifier sur des JSON réels (`fixtures/`) : valeur exacte de `tournament.game` pour MTG, types exacts (nombres / chaînes), présence d'autres clés dans `life`.

Constaté sur un JSON réel (M1, `fixtures/getpaird/round-active-life.json`) :
- `tournament.game` = `"Magic: The Gathering"`, `format` = `"Duel Commander"`, `mode` = `"1v1"` ;
- identifiants, tables, scores et `round_number` sont des **nombres** ; noms et bilans (`"1-0"`) des chaînes ;
- `round` contient aussi `id`, `timer_minutes` et `timer_buffer_until` (gardés dans `raw`) ;
- un pairing de `featured_slots` **embarque aussi sa propre `life`** (`players`, `updated_at`) : utilisée si la liste globale ne contient pas le match ;
- `life` par joueur : `registration_id`, `life`, `poison` ; le provider garde tout autre compteur numérique ;
- autres clés : `featured` (null), `multiplayer_pairings` (vide en 1v1, non géré en V1), `reveal_archetypes`, `config.slots`, et `p*_profile_url`, `p*_list_submission_id`, `is_featured`, `table_end`, `bracket_side` dans les pairings.

### 6.2 Comportements à reprendre du script

- En-tête `Accept: application/json`, timeout 15 s, décodage UTF-8 explicite.
- **Cookie de session optionnel** : accepter une valeur collée avec le préfixe `Cookie:` (le retirer) ; refuser une valeur qui ressemble à un en-tête `Set-Cookie` (`expires`, `path`, `domain`, `max-age`, `samesite`) avec un message clair ; utiliser un **cookie jar** qui conserve les cookies rafraîchis par getpaird.
- Détection des erreurs, chacune avec un **code d'erreur** et un message en français pour le dock :
  - `AUTH_REJECTED` : HTTP 401/403 (cookie expiré/invalide, ou overlay nécessitant une connexion) ;
  - `LOGIN_REDIRECT` : redirection vers une URL contenant `/login` → réinitialiser le jar à partir du cookie configuré ;
  - `NOT_JSON` : le corps ne commence pas par `{` ou `[` ;
  - `TIMEOUT`, `NETWORK`, `HTTP_<code>`, `PARSE`.
- **Mode rejeu** : lire un fichier JSON local au lieu de l'API (tests et répétitions sans tournoi).
- Option « enregistrer le JSON brut » (dernier `data.json`) pour le diagnostic.

### 6.3 Timer

Calculé par le serveur **chaque seconde** (même sans nouvelle réponse de l'API) :
- si `timer_paused_remaining` est présent → durée figée ;
- sinon → `timer_ends_at - maintenant`, borné à 0 ;
- format `mm:ss` (minutes pouvant dépasser 59).
En cas de panne de l'API, le timer continue à partir du dernier `timer_ends_at` connu.

## 7. Modèles normalisés (`packages/shared`)

```ts
interface TournamentSnapshot {
  fetchedAt: string;                 // ISO
  tournament: { name: string; game: string; format: string; status: string; twitchChannel: string };
  round: { number: number | null; label: string; status: string;
           timerEndsAt: string | null; timerPausedRemainingSec: number | null };
  featured: Record<1 | 2 | 3, string | null>;   // id de pairing
  pairings: Pairing[];
  standings: Standing[];
  raw: unknown;                      // JSON brut, pour les champs "chemin JSON"
}

interface Pairing {
  id: string; table: string | null; status: string; bye: boolean; draws: number | null;
  p1: MatchPlayer; p2: MatchPlayer | null;
}

interface MatchPlayer {
  id: string; name: string; username: string; score: number | null;
  record: string; archetype: string;
  counters: Record<string, number | string | null>;  // ex. { life: 17, poison: 2 } — dépend du profil de jeu
}

interface Standing { rank: number; name: string; record: string; matchPoints: number | null }
```

Les modèles doivent pouvoir évoluer : tout champ inconnu reste accessible via `raw`.

## 8. Interface Provider (extensibilité)

```ts
interface ProviderDefinition<C> {
  id: string;                         // "getpaird"
  displayName: string;
  configSchema: ZodSchema<C>;         // champs affichés dans le dock (URL, cookie, clé API…)
  secretFields: (keyof C)[];          // stockés dans secrets.json, masqués dans l'interface
  create(config: C): ProviderInstance;
}

interface ProviderInstance {
  fetch(signal: AbortSignal): Promise<TournamentSnapshot>;  // lève ProviderError { code, message }
  testConnection(): Promise<{ ok: boolean; message: string }>;
  dispose(): Promise<void>;
}
```

- Un registre de providers ; ajouter un site = ajouter un dossier dans `providers/` + l'enregistrer.
- Documenter la procédure dans `docs/PROVIDERS.md`.

## 9. Sources et poller

- **Source** = provider + configuration + secrets (ex. « Tournoi samedi » → getpaird + URL + cookie). Plusieurs Sources possibles (tournois simultanés). Chaque poste est rattaché à une Source.
- **Une boucle par Source**, jamais deux requêtes simultanées pour une même Source.
- **Intervalle adaptatif** (réglable) : rapide pendant une ronde en cours (défaut 0,5 s, minimum 0,25 s), lent sinon (défaut 5 s).
- Backoff progressif en cas d'erreurs répétées (plafonné, ex. 5 s).
- **État de la Source** : `OK` / `DEGRADED` (≥ 3 échecs consécutifs) / `DOWN` (aucun succès depuis N secondes, défaut 10 s), avec dernier succès, dernière erreur (code + message), latence. Diffusé à tous les docks.
- Ajouts M2 : états `STARTING` (avant la première réponse) et `STOPPED` (Source désactivée) ; indicateur **« reconnexion nécessaire »** (`AUTH_REJECTED` / `LOGIN_REDIRECT`) : une tentative toutes les 30 s seulement ; `Retry-After` respecté (429). Les cookies renouvelés par le site (`Set-Cookie`) sont **enregistrés** dans `secrets.json` (au plus une fois par minute, et à l'arrêt) pour survivre à un redémarrage.

### 9.1 Connexion navigateur (ajout validé avec l'utilisateur)

- Bouton « Se connecter » (dock, M5) / commande `cli login` (M2) : le serveur ouvre **Chrome** (par défaut), sinon Chromium ou Edge (`TEXTE_DISTANT_BROWSER` pour un autre chemin) avec un **profil dédié à la Source** (`<données>/browser-profiles/<source>`), sur la page de connexion du site (l'URL `/data` répond un simple 401 JSON sans redirection quand on n'est pas connecté) ; l'utilisateur se connecte normalement (e-mail, Discord, Google…).
- Le serveur lit les cookies par le protocole DevTools (WebSocket intégré à Node, sans Puppeteer) ; dès qu'ils ouvrent l'URL `/data`, il les enregistre dans `secrets.json` et ferme la fenêtre. Abandon si la fenêtre est fermée ou après 5 min.
- **Renouvellement silencieux** : sur `AUTH_REJECTED` / `LOGIN_REDIRECT`, si un profil existe, le même navigateur est relancé **sans fenêtre** (30 s max) ; au plus une tentative toutes les 10 min par Source. Sinon la Source reste « reconnexion nécessaire ».
- « Se déconnecter » supprime le profil et le cookie. Le cookie collé à la main reste possible (obligatoire sous Docker / serveur sans écran).
- Constat : le cookie de session getpaird s'appelle `getpaird-session` (avec `XSRF-TOKEN`).

## 10. Profils de jeu (`profiles/*.json`)

Un profil déclare les champs propres au jeu, où les lire, leurs défauts et préréglages. **V1 : `mtg.json` uniquement.**

```jsonc
{
  "id": "mtg",
  "displayName": "Magic: The Gathering",
  "match": { "game": ["mtg", "magic", "magic: the gathering"] },   // comparaison insensible à la casse ; à ajuster sur les JSON réels
  "playerCounters": [
    { "key": "life",   "label": "Points de vie", "type": "number", "source": "life",   "default": 20,
      "defaultByFormat": { "commander": 40, "duel commander": 20 } },   // format comparé exactement
    { "key": "poison", "label": "Poison",        "type": "number", "source": "poison", "default": 0 }
  ],
  "fieldPresets": {
    "p1.name":      { "mode": "API", "fallback": "KEEP_LAST", "default": "Joueur 1" },
    "p1.archetype": { "mode": "REQUIRED", "fallback": "KEEP_LAST", "default": "" },
    "p1.life":      { "mode": "API", "fallback": "KEEP_LAST" }
  }
}
```

- Sélection automatique via `tournament.game`, **forçable** par Source dans le dock. Profil `generic` de repli (champs communs seulement).
- Un champ absent du profil actif → valeur par défaut ou vide, signalé dans le dock.
- Ajouter un jeu = ajouter un fichier. Documenter dans `docs/PROFILES.md`.

## 11. Postes, slots et catalogue de champs

### 11.1 Postes et slots

```ts
interface Station { id: string; name: string; sourceId: string; token: string; slots: Slot[] }

interface Slot {
  id: string;                         // "A", "B", …
  label: string;
  target: { kind: "featured"; n: 1 | 2 | 3 } | { kind: "table"; table: string };
  onNewRound: "keep" | "prompt";      // garder le même n° de table, ou pop-up de choix
  locked: boolean;                    // « à l'antenne » : valeurs figées
}
```

- Le suivi se fait **toujours par choix de table** (featured slot getpaird ou numéro de table). **Pas de suivi par joueur.**
- Table introuvable dans la ronde / featured slot vide → champs du slot selon leur règle de secours + avertissement dans le dock.

### 11.2 Identifiants de champs

Les champs sont adressés **relativement à un poste**.

- Globaux : `tournament.name|game|format|status|twitch_channel`, `round.number|label|status|timer`, `list.pairings`, `list.standings`, `raw:<chemin.json>`.
- Par slot : `slot.<S>.table|score|draws|status|bye`, `slot.<S>.p1.name|username|score|record|archetype`, idem `p2`, et les compteurs du profil : `slot.<S>.p1.life`, `slot.<S>.p1.poison`, …
  - `score` = `"<p1_score> - <p2_score>"`.
- Listes multi-lignes avec **modèle de ligne** modifiable (placeholders) :
  - appariements, défaut `Table {table} : {p1}  {p1_score} - {p2_score}  {p2}`, et pour un bye `Table {table} : {p1} (BYE)` ;
  - classement, défaut `{rank}. {name}  {record}  ({match_points} pts)`.

## 12. Réglages par champ et résolution de la valeur

```ts
type FieldMode = "API" | "FORCED" | "REQUIRED" | "DEFAULT";
type Fallback  = "KEEP_LAST" | "DEFAULT" | "EMPTY";

interface FieldConfig { mode: FieldMode; manualValue?: string; defaultValue?: string; fallback: Fallback }
```

| Mode | Comportement |
|---|---|
| `API` | `manualValue` si elle est remplie (#42) ; sinon valeur de l'API ; si absente ou API en panne → règle de secours |
| `FORCED` | toujours `manualValue` |
| `REQUIRED` | valeur de l'API si non vide, sinon `manualValue` ; si les deux sont vides → **pop-up** de saisie dans les docks du poste |
| `DEFAULT` | toujours `defaultValue` |

- Héritage des réglages : **préréglage du profil → réglage du poste → réglage du champ dans le slot** (le plus précis l'emporte).
- **Ordre de résolution** : `FORCED` ou `API` avec `manualValue` (même sur un slot verrouillé, #42) → slot verrouillé (dernière valeur affichée) → `DEFAULT` → valeur API valide → règle de secours → pop-up si `REQUIRED` et vide.
- Chaque valeur résolue porte son **origine** (`api`, `manual`, `default`, `last_known`, `locked`, `empty`) et son âge, pour l'affichage dans le dock.
- Modifier une valeur dans le dock la passe en `FORCED` ; un bouton ↺ revient au mode précédent.
- Bouton global **« Tout passer en manuel »** par poste (panne prolongée).
- Le résolveur est une **fonction pure** (entrées : snapshot, état de la Source, profil, configs, dernière valeur) → testée exhaustivement.
- Décisions M3 (validées) : en `DEGRADED` le dernier snapshot reste utilisé, seuls `DOWN` et l'absence de snapshot déclenchent la règle de secours ; `round.timer` continue de défiler pendant une panne ; `KEEP_LAST` ne garde qu'une valeur venue du site ; la réponse à une demande de saisie (`REQUIRED`) et les dernières valeurs d'un slot sont oubliées quand il passe à un autre match ; dernières valeurs dans `state.json` (au plus toutes les 5 s).

## 13. API du serveur

### 13.1 REST (`/api`, JSON sauf mention)

- `GET /api/health`, `GET /api/version` → `{ version, protocolVersion }`
- Sources : `GET/POST /api/sources`, `GET/PUT/DELETE /api/sources/:id`, `POST /api/sources/:id/test`, `GET /api/sources/:id/status`, `GET /api/sources/:id/tables` (tables de la ronde courante, pour le choix dans le dock)
- Postes : `GET/POST /api/stations`, `GET/PUT/DELETE /api/stations/:id`, slots : `POST/PUT/DELETE /api/stations/:id/slots/:slotId`, `POST …/slots/:slotId/lock|unlock`
- Champs : `GET /api/stations/:id/fields` (catalogue + valeurs résolues + origine), `GET /api/stations/:id/fields/:fieldId` → **`text/plain`** (valeur brute, utile pour tests et intégrations simples), `PATCH /api/stations/:id/fields/:fieldId` (config)
- Profils : `GET /api/profiles`, `GET /api/profiles/:id`
- Secrets : jamais renvoyés en clair (masqués `••••`).

### 13.2 WebSocket (`/ws`) — à documenter dans `docs/PROTOCOL.md`

Messages JSON versionnés (`protocolVersion`, entier). Rôles : `plugin` et `dock`.

```
client → { type: "hello", role: "plugin"|"dock", stationId, token, protocolVersion, subscribe: "all" | string[] }
server → { type: "welcome", serverVersion, protocolVersion }   ou   { type: "error", code, message }
server → { type: "snapshot", values: { [fieldId]: { text, origin, updatedAt } } }   (état complet à la connexion)
server → { type: "values",   values: { … } }                                         (uniquement ce qui change)
server → { type: "sourceStatus", … }  { type: "prompt", kind: "requiredField"|"newRound", … }  (docks)
ping/pong toutes les 10 s ; le client se reconnecte avec backoff
```

Les docks utilisent aussi le WS pour recevoir les changements faits par d'autres docks.

## 14. Sortie `.txt` (abandonnée)

**Abandonnée** (décision de l'utilisateur, après M5) : le but du projet est de ne plus passer par des fichiers `.txt`. Les textes vont dans OBS par le plugin (§16) ; l'ancien script reste dans `legacy/` pour qui en a encore besoin.

## 15. Dock web (`packages/dock`)

Pages :
1. **Direct** (page principale, utilisable dans un dock OBS étroit, responsive) :
   - choix du poste ; indicateur d'état de la Source (🟢/🟠/🔴, âge de la dernière réponse) ; bandeau d'erreur explicite en cas de panne ;
   - un bloc par slot : choix de la cible (featured 1/2/3 ou liste des tables « Table 12 : Dupont vs Martin »), ligne « actuellement suivi », bouton 🔒 « À l'antenne » ;
   - tableau des champs : *Champ · Valeur API · Mode · Valeur manuelle · Défaut · Affiché* (couleur selon l'origine) ; édition directe ; ↺ ;
   - champs globaux (tournoi, ronde, timer, listes) ;
   - pop-ups : champ obligatoire vide, nouvelle ronde (si `onNewRound = prompt`).
2. **Sources** : provider, URL, cookie / clé (champ masqué), intervalles, mode rejeu, profil de jeu (auto/forcé), bouton « Tester la connexion », aide pour récupérer le cookie getpaird.
3. **Postes** : créer/modifier les postes et leurs slots, générer/afficher le jeton du poste.
4. **Profils** : lecture seule en V1 (édition en V2, M14).
5. **Paramètres / À propos** : version, mise à jour disponible.

Temps réel via WS, aucune action ne nécessite de recharger la page.

## 16. Plugin OBS C++ (`obs-plugin/`)

- Base : **`obs-plugintemplate`** (CMake, CI GitHub Actions Windows/Linux/macOS — macOS désactivé en V1).
- **Réglages globaux** (menu *Outils → Texte distant…*, boîte de dialogue Qt) : URL du serveur, identifiant du poste, jeton. Bouton « Tester ». Stockés dans la configuration du module OBS.
- **Source `remote_text`** (« Texte distant ») :
  - enveloppe une source texte native privée : `text_gdiplus_v3` sous Windows, `text_ft2_source_v2` sous Linux ;
  - ses propriétés = **liste déroulante du champ** (catalogue récupéré depuis le serveur) + texte de repli + toutes les propriétés de mise en forme de la source enfant (police, couleur, contour, alignement…) ;
  - rendu, largeur et hauteur délégués à la source enfant ; la propriété `text` de l'enfant est pilotée par le plugin.
- **Une seule connexion WS par instance d'OBS** (gestionnaire singleton) qui s'abonne aux champs utilisés par les sources existantes ; fil réseau dédié ; les mises à jour sont mises en file et appliquées aux sources enfants hors du fil réseau (ex. dans `video_tick`). Repli en interrogation HTTP si le WS est indisponible.
  - Choisir une bibliothèque WS compatible avec la chaîne de build OBS sur Windows et Linux (vérifier : Qt WebSockets n'est pas forcément fourni avec OBS ; alternatives : bibliothèque embarquée type IXWebSocket ou websocketpp+asio). Justifier le choix dans `docs/ARCHITECTURE.md`.
- Serveur injoignable → **garder la dernière valeur**, reconnexion automatique avec backoff, état visible dans la boîte de dialogue.
- **Dock automatique** : ajouter le dock web dans OBS via le panneau navigateur d'obs-browser s'il est disponible (`obs_frontend_add_dock_by_id` + panneau CEF) ; sinon, entrée de menu qui ouvre l'URL dans le navigateur + doc expliquant *Docks → Docks de navigateur personnalisés*.
- **Vérification de compatibilité** : comparer `protocolVersion` avec le serveur, avertir en cas d'écart.
- **Mises à jour** : au démarrage d'OBS, interroger les Releases GitHub (dernière version) ; si plus récente, notification avec lien de téléchargement.
- Paquets : installateur Windows, `.deb` pour Ubuntu 22.04/24.04 et Debian (OBS installé via PPA / paquet).
- Robustesse : aucune exception ou blocage ne doit pouvoir faire planter ou geler OBS.

**Réalisé en M7** (écarts au plan ci-dessus, soumis à l'utilisateur avec la PR ; voir `docs/PLUGIN.md` et `docs/ARCHITECTURE.md` §7) :
- bibliothèque WebSocket **IXWebSocket** (+ nlohmann/json) ; licence du plugin GPL-2.0, comme OBS ;
- **OBS ≥ 31.1** (le build Windows utilise OBS 31.1.1 de `buildspec.json`, le build Linux le PPA) au lieu de ≥ 30 ;
- abonnement à **tous** les champs du poste (`subscribe: "all"`) ; la liste des champs arrive par le message `catalog` ; **pas de repli HTTP** : la reconnexion WebSocket garde les dernières valeurs ;
- textes du plugin dans `obs-plugin/data/locale/{fr-FR,en-US}.ini` (format imposé par OBS, sans secret) ;
- paquets : archive Windows et `.deb` Ubuntu 24.04 produits par la CI, publiés dans les Releases depuis M8 ; installateur Windows du plugin en M9.

**Réalisé en M9** (choix validés par l'utilisateur ; voir `docs/PLUGIN.md`) :
- installateur Windows du plugin **séparé** de celui du serveur (Inno Setup, droits d'administrateur, `C:\ProgramData\obs-studio\plugins`), construit par `obs-plugin.yml` et publié dans la Release ;
- plugin Linux : **Ubuntu 24.04 seulement** en V1 (Ubuntu 22.04 et Debian : si besoin, #22) ;
- README en « porte d'entrée » qui couvre les points du §21 en renvoyant à `docs/` ; nouvelles pages `docs/TROUBLESHOOTING.md` (pannes, réseau, FAQ) et `docs/MIGRATION.md` (depuis le script).

## 17. Installation, exécution, mises à jour

- **Serveur Windows** : installateur (Inno Setup) avec option « lancer au démarrage de la session », raccourci pour ouvrir le dock.
- **Serveur Linux** : `.deb` avec service systemd (`texte-distant.service`), dossier de données dans `/var/lib/…` ou `~/.local/share/…`.
- **Serveur en ligne** (V2, M11-M12) : image Docker + exemple `docker-compose.yml` et `Caddyfile` (HTTPS automatique).
- Configuration : port, dossier de données, mode (`local` / `online`) via fichier ou variables d'environnement.
- **Mises à jour** : le serveur interroge les Releases GitHub et affiche un bandeau dans le dock (V1 : téléchargement manuel ; V2, M15 : mise à jour en un clic pour l'installateur Windows et les portables, commande à copier pour le `.deb`, `docker compose pull` pour Docker).
- Versionnement **SemVer**, `CHANGELOG.md`, un tag `vX.Y.Z` déclenche le build et la publication de tous les artefacts.

**Réalisé en M8** (écarts au plan ci-dessus, validés par l'utilisateur ; voir `docs/INSTALL.md` et `docs/ARCHITECTURE.md` §8) :
- serveur livré sous **deux formes** à chaque version : runtime Node embarqué + bundle esbuild (installateur Windows Inno Setup, `.deb`) et exécutable unique Node SEA (archives portables `.zip` / `.tar.gz`) ;
- **Docker** (image, `docker-compose.yml`, `Caddyfile`) et mode `online` **reportés en V2** ; pas de réglage `mode` en V1 ;
- `.deb` : service systemd **utilisateur** lié à la session de bureau (fenêtre « Se connecter » visible), données dans `~/.local/share/texte-distant` ;
- configuration : variables d'environnement ou fichier `server.env` dans le dossier de données ; `TEXTE_DISTANT_UPDATE_CHECK=off` coupe la recherche de mise à jour ;
- installateur Windows du **plugin** reporté en **M9** ; le plugin est publié dans la même Release (`.zip` et `.deb`).

## 18. Sécurité

- Mode `local` : jeton par poste (requis pour les plugins), accès au dock optionnellement protégé par un mot de passe.
- Mode `online` (V2, M10-M11) : HTTPS obligatoire, comptes utilisateurs pour le dock (rôles admin / opérateur), jetons par poste, limitation de débit, CORS restreint.
- Secrets chiffrés au repos, jamais renvoyés par l'API ni écrits dans les logs (masquer cookies et jetons).
- Rappeler dans le README que le cookie getpaird permet d'agir au nom de l'utilisateur.

## 19. Tests et qualité

- ESLint + Prettier, TypeScript `strict`.
- Tests unitaires (Vitest) : normalisation getpaird (fixtures), calcul du timer, **résolveur de champs** (tous les modes × états de l'API × verrou), modèles de lignes, gestion des cookies et des erreurs.
- Tests d'intégration : serveur en **mode rejeu** + client WS de test (snapshot initial, diffs, reconnexion, panne simulée).
- Fixtures anonymisées dans `fixtures/` (demander à l'utilisateur des `data.json` réels : ronde en cours, ronde en pause, entre deux rondes, bye, life vide `[]`).
- Plugin : build CI sur Windows et Linux ; checklist de tests manuels dans `docs/`.

## 20. Jalons (ordre de développement)

**V1 — local, getpaird, MTG**
- **M0** — Monorepo, outillage (pnpm, TS, lint, Vitest, CI), `CLAUDE.md`, `.gitignore`, `legacy/` (script sans `.ini`).
- **M1** — `shared` (modèles, schémas, protocole) + provider getpaird + mode rejeu + tests sur fixtures.
- **M2** — Stockage JSON + secrets, Sources, poller adaptatif, état de Source, timer, connexion navigateur (§9.1) et commandes `cli`.
- **M3** — Profils de jeu (`mtg.json`, `generic`), postes/slots, catalogue de champs, résolveur + tests.
- **M4** — API REST + WebSocket + `docs/PROTOCOL.md`.
- **M5** — Dock web (Direct, Sources, Postes, pop-ups, état, bouton « Se connecter » et alerte « reconnexion nécessaire »).
- ~~**M6** — Sortie `.txt` de compatibilité.~~ Abandonné (§14) : on passe directement au plugin.
- **M7** — Plugin OBS : réglages, source `remote_text`, WS, dock automatique, compatibilité, builds Windows/Linux.
- **M8** — Packaging serveur (Windows, `.deb` ; Docker reporté en V2), vérification des mises à jour, Releases.
- **M9** — `README.md` complet + `docs/`, installateur Windows du plugin.

**V2 — en ligne et confort** (planifiée avec l'utilisateur le 2026-12-20 ; V1 publiée en 1.0.0)
- **M10** — Comptes du dock (#39) : utilisateurs `admin` (tout) ou `operator` (page Direct : modes et valeurs des
  champs, cibles des slots, « À l'antenne », demandes, « Tout passer en manuel », « Se connecter » et « Tester » d'une
  Source sans en changer les réglages ; le reste en lecture seule). Comptes et sessions dans `users.json` (droits
  600, hors `config.json` : un retour en 1.0 garde ses données, le dock y redevient ouvert) ; mots de passe hachés
  (scrypt, `node:crypto`), sessions enregistrées (jeton haché, expiration) pour survivre à un redémarrage. Premier
  admin créé depuis le dock tant qu'aucun compte n'existe ; en secours (mot de passe oublié, serveur sans écran),
  `texte-distant --set-password <nom>` (la commande `cli` n'est pas livrée) ; page **Utilisateurs** (admin). En local
  sans compte, le dock reste ouvert comme en V1 ; `TEXTE_DISTANT_DOCK_PASSWORD` devient un compte admin.
- **M11** — Mode `online` (#17) : `TEXTE_DISTANT_MODE=online` et `TEXTE_DISTANT_PUBLIC_URL=https://…` ; comptes
  obligatoires (refus de démarrer sans admin) ; HTTPS par un proxy inverse (Caddy) : requête refusée si elle n'est
  pas arrivée en HTTPS (`X-Forwarded-Proto` du seul proxy de confiance) ; nom d'hôte et origine limités à l'URL
  publique (CORS restreint) ; limitation de débit (connexion, API) ; « Se connecter » masqué, cookie collé à la main
  (§9.1) ; plugins en `wss://` avec le jeton du poste (déjà géré par le plugin).
- **M12** — Image Docker (#18) : `Dockerfile` (runtime Node + bundle), données dans un volume, `docker-compose.yml`
  et `Caddyfile` d'exemple (HTTPS automatique), image publiée sur GitHub Container Registry par `release.yml` à
  chaque tag ; `docs/INSTALL.md` (fr/en).
- **M13** — Modifications simultanées (#26, suite de la correction simple de la 0.9.0) : version des Sources et des
  postes, `409 Conflict` si un enregistrement part d'une version dépassée et message du dock pour recharger ;
  changements des Sources envoyés par WebSocket.
- **M14** — Éditeur de profils (#20) : profils de l'utilisateur dans `<données>/profiles/` (profils livrés en
  lecture seule, copiables), `POST/PUT/DELETE /api/profiles` validés par zod, page **Profils** modifiable (admin).
- **M15** — Mise à jour en un clic (#19, admin) : installateur Windows téléchargé depuis la Release, vérifié par
  `SHA256SUMS.txt`, lancé en silencieux puis serveur relancé ; portables : fichier remplacé puis relance ; `.deb` :
  le dock affiche la commande à copier ; Docker : `docker compose pull`. Le plugin OBS garde son lien de
  téléchargement.

Versions mineures (1.x) au fil des jalons : rien ne casse pour une installation locale ; le moment de chaque
version se décide avec l'utilisateur.

**Si besoin** (sortis de la V2 le 2026-12-20) : secrets dans le trousseau du système (#21 : bibliothèque native peu
compatible avec l'exécutable unique et Docker, le fichier chiffré suffit) ; plugin pour Ubuntu 22.04 et Debian
(#22, sur demande).
**V3** — autres providers (sites de pairing), autres profils TCG, overlays HTML (source navigateur par champ / par slot).

## 21. Contenu attendu du `README.md`

1. Présentation et schéma simple.
2. Installation du serveur (Windows, Linux ; Docker en V2) : voir `docs/INSTALL.md`.
3. Installation du plugin OBS (Windows, Debian/Ubuntu).
4. Premier démarrage : créer une Source getpaird (URL de l'overlay, **comment récupérer le cookie** dans le navigateur et pourquoi il doit rester privé), tester la connexion.
5. Créer un poste et ses slots, configurer le plugin dans OBS (URL, poste, jeton).
6. Ajouter des sources « Texte distant » et choisir les champs ; liste des champs disponibles.
7. Utiliser le dock : choix des tables, modes des champs, valeurs par défaut, verrou « à l'antenne », pop-ups.
8. Pannes : signification des indicateurs et des messages, que faire.
9. Migration depuis `getpaird_to_txt.ps1` : remplacer les sources texte « lire depuis un fichier » par des sources « Texte distant ».
10. Mises à jour.
11. Pare-feu / réseau (port du serveur à ouvrir sur la machine serveur uniquement).
12. Dépannage / FAQ.

## 22. Points à vérifier avant ou pendant le développement

- Valeur exacte de `tournament.game` (et `format`) pour MTG dans getpaird ; contenu possible de `life` (autres compteurs ?).
- Fréquence d'interrogation acceptable par getpaird (conditions d'utilisation, limitation de débit).
- Disponibilité du panneau navigateur (obs-browser / CEF) pour les plugins tiers sur les builds Windows et Linux (PPA) d'OBS.
- Bibliothèque WebSocket pour le plugin (section 16).
- ~~Méthode de packaging du serveur en exécutable unique (Node SEA vs runtime embarqué).~~ Les deux (M8).
