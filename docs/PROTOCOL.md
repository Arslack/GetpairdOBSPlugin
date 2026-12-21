# Protocole : API REST et WebSocket

🇬🇧 [English version](en/PROTOCOL.md)

Comment le dock et le plugin OBS parlent au serveur (PLAN.md §13). Le serveur est la seule source
de vérité : les clients affichent ce qu'il envoie et lui transmettent les réglages.

## 1. Démarrage du serveur

```bash
pnpm --filter @texte-distant/server dev     # depuis les sources
pnpm --filter @texte-distant/server start   # après pnpm build
```

Serveur installé (installateur, `.deb`, portable) : voir [`INSTALL.md`](INSTALL.md). Les variables
peuvent aussi être écrites dans `server.env`, dans le dossier de données (une variable déjà définie
l'emporte sur le fichier).

| Variable                      | Défaut                          | Rôle                                                                                                                             |
| ----------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `TEXTE_DISTANT_HOST`          | `127.0.0.1`                     | Adresse d'écoute ; `0.0.0.0` ouvre le serveur aux autres PC du réseau                                                            |
| `TEXTE_DISTANT_PORT`          | `8787`                          | Port HTTP et WebSocket                                                                                                           |
| `TEXTE_DISTANT_DOCK_PASSWORD` | _(aucun)_                       | Crée le compte administrateur `admin` avec ce mot de passe tant qu'aucun compte n'existe                                         |
| `TEXTE_DISTANT_DATA_DIR`      | voir [`SOURCES.md`](SOURCES.md) | Dossier de données                                                                                                               |
| `TEXTE_DISTANT_LANG`          | langue du système               | `fr` ou `en` : langue des messages                                                                                               |
| `TEXTE_DISTANT_ALLOWED_HOSTS` | _(aucun)_                       | Noms du serveur acceptés en plus des adresses IP, de `localhost` et du nom de ce PC (ex. `pc-obs.lan`), séparés par des virgules |
| `TEXTE_DISTANT_DOCK_DIR`      | `packages/dock/dist/browser`    | Dossier du dock construit, servi sur `/dock/` (serveur installé : dossier `dock` à côté du programme)                            |
| `TEXTE_DISTANT_UPDATE_CHECK`  | `on`                            | `off` : ne pas chercher de nouvelle version sur GitHub                                                                           |
| `TEXTE_DISTANT_BROWSER`       | Chrome, Edge ou Chromium trouvé | Chemin du navigateur de la fenêtre **Se connecter**                                                                              |

Options du programme : `--version` affiche la version ; `--open-dock` ouvre le dock du serveur de ce
PC dans le navigateur, au port des réglages (raccourcis **Texte distant (dock)**) ;
`--set-password <nom> [--role admin|operator]` crée un compte du dock (administrateur par défaut)
ou change son mot de passe, demandé dans le terminal (serveur arrêté : voir
[`TROUBLESHOOTING.md`](TROUBLESHOOTING.md)).

Par défaut, seul ce PC peut joindre le serveur. Ouvert au réseau sans compte du dock, le serveur le
signale au démarrage : n'importe qui sur le réseau local pourrait alors changer les textes.

Le dock web est servi sur `/dock/` (`/` y mène) : voir [`DOCK.md`](DOCK.md).

## 2. API REST

Préfixe `/api`, corps en JSON. Une erreur répond toujours :

```json
{ "error": { "code": "NOT_FOUND", "message": "Poste introuvable : table-9" } }
```

| Statut | Code                                     | Cas                                                                           |
| ------ | ---------------------------------------- | ----------------------------------------------------------------------------- |
| 400    | `INVALID_REQUEST`                        | Corps invalide (le message dit quel champ)                                    |
| 400    | `REFUSED`, ou le code de l'erreur métier | Action refusée (slot inconnu, Source utilisée…)                               |
| 401    | `UNAUTHORIZED`, `BAD_LOGIN`              | Session du dock absente ou invalide, mauvais nom ou mot de passe              |
| 403    | `FORBIDDEN`                              | Action réservée aux administrateurs (session d'un opérateur)                  |
| 403    | `FORBIDDEN_ORIGIN`, `FORBIDDEN_HOST`     | Requête venue d'une page d'un autre site, ou nom de serveur inconnu (voir §4) |
| 404    | `NOT_FOUND`                              | Adresse, Source, poste, champ ou profil inconnu                               |
| 429    | `TOO_MANY_ATTEMPTS`                      | Trop d'essais de connexion ratés (en-tête `Retry-After`)                      |
| 500    | `INTERNAL`                               | Erreur inattendue (détail dans la console du serveur)                         |

### Comptes du dock

Tant qu'aucun compte n'existe, rien n'est demandé : le dock est ouvert, comme en 1.0. Dès qu'un
compte existe, toutes les routes sauf `/api/health`, `/api/version`, `/api/login` et `/api/me`
exigent l'en-tête `Authorization: Bearer <session>` (401 `UNAUTHORIZED` sinon) :

1. `POST /api/login` `{ "name", "password" }` → `{ "token": "<session>", "user" }` (nom sans
   distinction de majuscules ; 401 `BAD_LOGIN`). Au-delà de 5 essais en 15 minutes depuis une même
   adresse, ou de 20 sur un même nom (sauf depuis une adresse déjà connectée), sans connexion réussie : 429 `TOO_MANY_ATTEMPTS` jusqu'à la fin de la fenêtre.
2. La session vaut 30 jours, redémarrages compris, jusqu'à `POST /api/logout`, la suppression du
   compte ou le changement de son mot de passe.

Rôles : `admin` fait tout. `operator` lit tout sauf les comptes, et ne peut que piloter : valeurs,
réglages d'un champ, réponses aux demandes, verrou et cible d'un slot existant (`PUT …/slots/:slot/target`), « tout en manuel »,
**Se connecter** et **Tester** une Source, son propre mot de passe. Toute autre action répond 403
`FORBIDDEN`.

Comptes et sessions sont gardés dans `users.json` (dossier de données, lisible par son seul
propriétaire) : mots de passe hachés avec scrypt, sessions gardées par leur empreinte SHA-256.
Un mot de passe fait 8 caractères au moins, un nom 1 à 32 caractères.

| Méthode et chemin       | Réponse                                                                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/login`       | `{ "token", "user" }` ; 400 `NO_ACCOUNTS` tant qu'aucun compte n'existe                                                           |
| `POST /api/logout`      | 204                                                                                                                               |
| `GET /api/me`           | `{ "accounts", "user": { "id", "name", "role" } \| null, "role" }` : `role` vaut `admin` pour un dock ouvert, `null` sans session |
| `PUT /api/me/password`  | `{ "current", "password" }` → 204 (400 `BAD_PASSWORD`) ; ferme les autres sessions du compte                                      |
| `POST /api/setup`       | `{ "name", "password" }` → 201 `{ "token", "user" }` : premier administrateur (dock ouvert)                                       |
| `GET /api/users`        | `[{ "id", "name", "role" }]` (administrateurs)                                                                                    |
| `POST /api/users`       | `{ "name", "role", "password" }` → 201 ; 400 `NAME_TAKEN`                                                                         |
| `PUT /api/users/:id`    | Clés données parmi `name`, `role`, `password` ; un nouveau mot de passe ferme ses sessions                                        |
| `DELETE /api/users/:id` | 204 ; 400 `LAST_ADMIN` pour le dernier administrateur (de même pour le rétrograder)                                               |

`POST /api/setup` répond 400 `ALREADY_SET_UP` dès qu'un compte existe.

### Serveur

| Méthode et chemin  | Réponse                                                    |
| ------------------ | ---------------------------------------------------------- |
| `GET /api/health`  | `{ "status": "ok" }`                                       |
| `GET /api/version` | `{ "version": "…", "protocolVersion": 1, "update": null }` |

`GET /api/settings/server` → `{ "port", "savedPort", "file", "portFromEnvironment" }` : port en
cours, port enregistré dans `server.env` (`null` sans), chemin du fichier, et si une variable
d'environnement impose le port. `PUT /api/settings/server` `{ "port": 1…65535 }` l'enregistre pour
le prochain démarrage et renvoie la même réponse.

### Sources

Une Source renvoyée par l'API contient ses réglages, `secrets` (chaque champ secret vaut `"••••"`
s'il est enregistré, `""` sinon : **jamais la valeur**), `state` (état de l'interrogation) et
`canLogin` (fenêtre de connexion possible).

| Méthode et chemin              | Corps / réponse                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| `GET /api/sources`             | Liste                                                                                     |
| `POST /api/sources`            | `{ name, providerId?, config?, enabled?, polling?, profileId? }` → 201                    |
| `GET /api/sources/:id`         | Source                                                                                    |
| `PUT /api/sources/:id`         | Mêmes champs, tous facultatifs ; un secret renvoyé à `"••••"` reste inchangé              |
| `DELETE /api/sources/:id`      | 204 (refusé si un poste l'utilise)                                                        |
| `POST /api/sources/:id/test`   | `{ ok, message }` : une requête au site avec les réglages enregistrés                     |
| `GET /api/sources/:id/status`  | État (`status`, `needsLogin`, `lastError`…) ou `null`                                     |
| `GET /api/sources/:id/tables`  | Tables de la ronde : `{ pairingId, table, p1, p2, bye, featured }`                        |
| `POST /api/sources/:id/login`  | 202 ; la fenêtre s'ouvre sur le PC du serveur, le résultat arrive par WebSocket (`login`) |
| `POST /api/sources/:id/logout` | 204 : oublie le cookie et le profil du navigateur                                         |

### Postes

| Méthode et chemin               | Corps / réponse                                                                    |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `GET /api/stations`             | Liste                                                                              |
| `POST /api/stations`            | `{ name, sourceId }` → 201 `{ station, token }`                                    |
| `GET /api/stations/:id`         | Poste (sans jeton)                                                                 |
| `PUT /api/stations/:id`         | `{ name?, sourceId?, templates? }` ; `null` remet un modèle de ligne par défaut    |
| `DELETE /api/stations/:id`      | 204                                                                                |
| `POST /api/stations/:id/token`  | `{ token }` : nouveau jeton, les plugins connectés avec l'ancien sont coupés       |
| `GET /api/stations/:id/state`   | `{ slots, prompts }`                                                               |
| `POST /api/stations/:id/manual` | Passe les champs affichés en manuel avec leur valeur actuelle (« tout en manuel ») |

Le jeton d'un poste n'est donné qu'à la création et à la régénération, jamais par un `GET`.

### Slots

| Méthode et chemin                             | Corps / réponse                                     |
| --------------------------------------------- | --------------------------------------------------- |
| `POST` ou `PUT /api/stations/:id/slots/:slot` | `{ label?, target?, onNewRound?, locked? }` → poste |
| `PUT /api/stations/:id/slots/:slot/target`    | `{ target }` → poste ; slot existant seulement      |
| `DELETE /api/stations/:id/slots/:slot`        | Poste                                               |
| `POST /api/stations/:id/slots/:slot/lock`     | « À l'antenne » : valeurs figées                    |
| `POST /api/stations/:id/slots/:slot/unlock`   | Fin du gel                                          |

`target` : `{ "kind": "featured", "n": 1 }` (match mis en avant 1 à 3) ou
`{ "kind": "table", "table": "12" }` (voir [`FIELDS.md`](FIELDS.md)). Un champ absent du
corps garde sa valeur.

### Champs

| Méthode et chemin                              | Corps / réponse                                                                                                                                                                                                                                 |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/stations/:id/fields?lang=`           | Catalogue : `{ id, label, slotId, value, apiValue, config }` par champ ; `apiValue` est la valeur du site, `?lang=fr` ou `en` les libellés dans une autre langue que celle du serveur                                                           |
| `GET /api/stations/:id/fields/:field`          | Texte brut affiché (`text/plain`), pratique pour tester                                                                                                                                                                                         |
| `PATCH /api/stations/:id/fields/:field`        | Réglages d'un niveau (`mode`, `defaultValue`, `fallback`…) : les clés données remplacent les leurs, une clé à `null` est retirée, les autres sont gardées ; un corps `null` retire le niveau. `:field` peut être un champ sans slot (`p1.name`) |
| `PUT /api/stations/:id/fields/:field/value`    | `{ text }` : valeur manuelle                                                                                                                                                                                                                    |
| `DELETE /api/stations/:id/fields/:field/value` | Retour au réglage précédent                                                                                                                                                                                                                     |
| `POST /api/stations/:id/fields/:field/answer`  | `{ text }` : réponse à une demande de saisie → 204                                                                                                                                                                                              |

### Profils

| Méthode et chemin       | Réponse                                             |
| ----------------------- | --------------------------------------------------- |
| `GET /api/profiles`     | Liste ; `name` est le nom dans la langue du serveur |
| `GET /api/profiles/:id` | Profil                                              |

## 3. WebSocket `/ws`

Chaque message est un objet JSON avec un `type`. Version du protocole : **1**
(`PROTOCOL_VERSION` dans `packages/shared`).

### Connexion

Le client envoie d'abord `hello` :

```json
{
  "type": "hello",
  "role": "plugin",
  "protocolVersion": 1,
  "stationId": "table-1",
  "token": "<jeton du poste>",
  "subscribe": ["slot.A.p1.name", "slot.A.p1.life"]
}
```

| Champ       | Plugin                                                              | Dock                                                         |
| ----------- | ------------------------------------------------------------------- | ------------------------------------------------------------ |
| `stationId` | Obligatoire                                                         | Facultatif : poste dont il reçoit valeurs, demandes et slots |
| `token`     | Jeton du poste                                                      | Session de `POST /api/login` (s'il existe des comptes)       |
| `subscribe` | `"all"` (défaut) ou liste de champs                                 | Ignoré : le dock reçoit tout                                 |
| `language`  | `fr` ou `en` : libellés du `catalog` (langue du serveur par défaut) | Ignoré                                                       |

Le serveur répond `welcome`, puis :

- **dock** : `account` (ses droits), `stations`, un `sourceStatus` par Source, puis `snapshot` du poste choisi (avec
  `prompts` et `slots`) ;
- **plugin** : `snapshot` (valeurs des seuls champs abonnés), puis `catalog` (liste des champs du
  poste).

Ensuite, seuls les changements sont envoyés.

Le plugin OBS de ce dépôt envoie `subscribe: "all"` et la langue d'OBS (voir
[`PLUGIN.md`](PLUGIN.md)).

### Messages du serveur

| `type`         | Destinataires         | Contenu                                                                                                                         |
| -------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `welcome`      | tous                  | `serverVersion`, `protocolVersion`                                                                                              |
| `snapshot`     | tous                  | `stationId`, `values` ; dock : `prompts`, `slots`, `apiValues`                                                                  |
| `catalog`      | plugin                | `stationId`, `fields` : `{ id, label, slotId }` de chaque champ du poste ; renvoyé quand la liste change (slots, profil de jeu) |
| `values`       | plugin, dock du poste | `stationId`, `values` : uniquement les champs qui ont changé                                                                    |
| `apiValues`    | dock du poste         | `stationId`, `values` : valeurs du site qui ont changé (`null` : aucune)                                                        |
| `prompt`       | dock du poste         | `stationId`, `prompt` : saisie demandée à l'opérateur                                                                           |
| `promptClosed` | dock du poste         | `stationId`, `prompt` : demande devenue inutile                                                                                 |
| `slots`        | dock du poste         | `stationId`, `slots` : match suivi par chaque slot                                                                              |
| `account`      | docks                 | `account` : réponse de `GET /api/me` ; renvoyé à chaque changement des comptes (rôle changé…)                                   |
| `stations`     | docks                 | `stations` : liste à jour                                                                                                       |
| `sourceStatus` | docks                 | `sourceId`, `state`                                                                                                             |
| `login`        | docks                 | `sourceId`, `result` : `{ ok, message }` ou `{ ok: false, reason, message }` ; jamais le cookie                                 |
| `ping`, `pong` | tous                  | Maintien de la connexion                                                                                                        |
| `error`        | tous                  | `code`, `message`                                                                                                               |

Une valeur (`values`, `snapshot`) a la forme `{ text, origin, updatedAt }` : `text` est la chaîne
à afficher, `origin` d'où elle vient (`api`, `manual`, `last_known`… voir [`FIELDS.md`](FIELDS.md)),
`updatedAt` depuis quand elle est affichée.

### Maintien de la connexion

Le serveur envoie `ping` toutes les 10 s ; un client qui n'a rien envoyé depuis le ping précédent
est coupé. Le client répond `pong` (tout message compte). Il peut aussi envoyer `ping` : le
serveur répond `pong`. Après une coupure, le client se reconnecte et renvoie `hello` : le
`snapshot` lui redonne l'état complet.

### Erreurs

| `code`              | Fermeture                          | Cas                                                                                                                    |
| ------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `BAD_MESSAGE`       | 4400 avant `welcome`, sinon aucune | JSON invalide, `type` inconnu, champ invalide                                                                          |
| `HELLO_REQUIRED`    | 4400                               | Autre message que `hello` (ou `ping`) avant `welcome`                                                                  |
| `AUTH_FAILED`       | 4401                               | Mauvais jeton de poste ou session du dock ; plugin : aussi poste inconnu ; dock : session fermée (déconnexion, compte) |
| `AUTH_REQUIRED`     | 4403                               | Dock ouvert, sans session, alors qu'un premier compte vient d'être créé : se reconnecter avec une session              |
| `STATION_NOT_FOUND` | 4404                               | Dock : poste inconnu ; tous : poste supprimé pendant la connexion                                                      |
| `TOKEN_CHANGED`     | 4409                               | Jeton régénéré : le plugin doit utiliser le nouveau                                                                    |
| `PROTOCOL_VERSION`  | 4426                               | Versions différentes : mettre à jour le plugin ou le serveur                                                           |

Un client ne doit pas se reconnecter en boucle après 4401, 4409 ou 4426 : il faut une action de
l'utilisateur (nouveau jeton, mise à jour).

## 4. Sécurité

- Les cookies et secrets des Sources ne sortent jamais du serveur (`"••••"` dans l'API, rien dans
  le message `login`).
- Jetons et mots de passe sont comparés en temps constant ; le serveur ne journalise pas les
  requêtes (elles portent la session ou le jeton).
- En réseau local, créer des comptes (page **Utilisateurs** du dock). Le jeton d'un poste ne donne
  accès qu'aux valeurs de ce poste, en lecture.
- Une session fermée (déconnexion, compte supprimé, mot de passe changé) ferme aussitôt les
  connexions WebSocket des docks qui l'utilisaient (4401 `AUTH_FAILED`) ; un dock dont le rôle
  change en est prévenu aussitôt (`account`).
- Une page web d'un autre site ouverte sur le PC du serveur ne peut pas le piloter : toute requête
  dont l'en-tête `Origin` n'est pas le serveur lui-même est refusée (403 `FORBIDDEN_ORIGIN`), de même
  qu'un en-tête `Host` qui n'est ni une adresse IP, ni `localhost`, ni le nom de ce PC, ni un nom de
  `TEXTE_DISTANT_ALLOWED_HOSTS` (403 `FORBIDDEN_HOST`, contre le « DNS rebinding »). OBS et `curl`
  n'envoient pas d'`Origin`.
- L'authentification se décide sur la route reconnue, jamais sur l'URL brute (un chemin encodé
  comme `/%61pi/…` ne contourne pas les comptes).
