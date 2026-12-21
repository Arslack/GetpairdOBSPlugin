# Protocol: REST API and WebSocket

🇫🇷 [Version française](../PROTOCOL.md)

How the dock and the OBS plugin talk to the server (PLAN.md §13). The server is the only source
of truth: clients display what it sends and pass settings to it.

## 1. Starting the server

```bash
pnpm --filter @texte-distant/server dev     # from the sources
pnpm --filter @texte-distant/server start   # after pnpm build
```

Installed server (installer, `.deb`, portable): see [`INSTALL.md`](INSTALL.md). The variables can
also be written in `server.env`, in the data folder (a variable already set wins over the file).

| Variable                      | Default                        | Role                                                                                                            |
| ----------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `TEXTE_DISTANT_HOST`          | `127.0.0.1`                    | Listening address; `0.0.0.0` opens the server to the other PCs on the network                                   |
| `TEXTE_DISTANT_PORT`          | `8787`                         | HTTP and WebSocket port                                                                                         |
| `TEXTE_DISTANT_DOCK_PASSWORD` | _(none)_                       | Creates the administrator account `admin` with this password while no account exists                            |
| `TEXTE_DISTANT_DATA_DIR`      | see [`SOURCES.md`](SOURCES.md) | Data folder                                                                                                     |
| `TEXTE_DISTANT_LANG`          | system language                | `fr` or `en`: language of the messages                                                                          |
| `TEXTE_DISTANT_ALLOWED_HOSTS` | _(none)_                       | Server names accepted besides IP addresses, `localhost` and this PC's name (e.g. `pc-obs.lan`), comma-separated |
| `TEXTE_DISTANT_DOCK_DIR`      | `packages/dock/dist/browser`   | Folder of the built dock, served on `/dock/` (installed server: `dock` folder next to the program)              |
| `TEXTE_DISTANT_UPDATE_CHECK`  | `on`                           | `off`: do not look for a new version on GitHub                                                                  |
| `TEXTE_DISTANT_BROWSER`       | Chrome, Edge or Chromium found | Path of the browser of the **Log in** window                                                                    |

Program options: `--version` prints the version; `--open-dock` opens the dock of this PC's server in
the browser, at the port of the settings (**Texte distant (dock)** shortcuts);
`--set-password <name> [--role admin|operator]` creates a dock account (administrator by default)
or changes its password, asked in the terminal (server stopped: see
[`TROUBLESHOOTING.md`](TROUBLESHOOTING.md)).

By default, only this PC can reach the server. When it is open to the network without a dock
account, the server says so at startup: anyone on the local network could then change the texts.

The web dock is served on `/dock/` (`/` leads to it): see [`DOCK.md`](DOCK.md).

## 2. REST API

Prefix `/api`, JSON bodies. An error always answers:

```json
{ "error": { "code": "NOT_FOUND", "message": "Station not found: table-9" } }
```

| Status | Code                                       | Case                                                                 |
| ------ | ------------------------------------------ | -------------------------------------------------------------------- |
| 400    | `INVALID_REQUEST`                          | Invalid body (the message says which field)                          |
| 400    | `REFUSED`, or the code of the domain error | Refused action (unknown slot, Source in use…)                        |
| 401    | `UNAUTHORIZED`, `BAD_LOGIN`                | Missing or invalid dock session, wrong name or password              |
| 403    | `FORBIDDEN`                                | Only administrators can do this (session of an operator)             |
| 403    | `FORBIDDEN_ORIGIN`, `FORBIDDEN_HOST`       | Request from a page of another site, or unknown server name (see §4) |
| 404    | `NOT_FOUND`                                | Unknown address, Source, station, field or profile                   |
| 429    | `TOO_MANY_ATTEMPTS`                        | Too many failed login attempts (`Retry-After` header)                |
| 500    | `INTERNAL`                                 | Unexpected error (details in the server console)                     |

### Dock accounts

While no account exists, nothing is asked: the dock is open, as in 1.0. As soon as an account
exists, every route except `/api/health`, `/api/version`, `/api/login` and `/api/me` requires the
header `Authorization: Bearer <session>` (401 `UNAUTHORIZED` otherwise):

1. `POST /api/login` `{ "name", "password" }` → `{ "token": "<session>", "user" }` (name in any
   case; 401 `BAD_LOGIN`). Beyond 5 attempts in 15 minutes from one address, or 20 on one name (except from an address that already logged in), without a
   successful login: 429 `TOO_MANY_ATTEMPTS` until the window ends.
2. The session lasts 30 days, restarts included, until `POST /api/logout`, the removal of the
   account or a change of its password.

Roles: `admin` does everything. `operator` reads everything but the accounts, and can only run the
show: values, settings of a field, answers to prompts, lock and target of an existing slot (`PUT …/slots/:slot/target`), "all manual",
**Log in** and **Test** a Source, its own password. Any other action answers 403 `FORBIDDEN`.

Accounts and sessions are kept in `users.json` (data folder, readable by its owner only):
passwords hashed with scrypt, sessions kept by their SHA-256 digest. A password has 8 characters
at least, a name 1 to 32 characters.

| Method and path         | Answer                                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/login`       | `{ "token", "user" }`; 400 `NO_ACCOUNTS` while no account exists                                                                 |
| `POST /api/logout`      | 204                                                                                                                              |
| `GET /api/me`           | `{ "accounts", "user": { "id", "name", "role" } \| null, "role" }`: `role` is `admin` for an open dock, `null` without a session |
| `PUT /api/me/password`  | `{ "current", "password" }` → 204 (400 `BAD_PASSWORD`); closes the other sessions                                                |
| `POST /api/setup`       | `{ "name", "password" }` → 201 `{ "token", "user" }`: first administrator (open dock)                                            |
| `GET /api/users`        | `[{ "id", "name", "role" }]` (administrators)                                                                                    |
| `POST /api/users`       | `{ "name", "role", "password" }` → 201; 400 `NAME_TAKEN`                                                                         |
| `PUT /api/users/:id`    | Keys given among `name`, `role`, `password`; a new password closes its sessions                                                  |
| `DELETE /api/users/:id` | 204; 400 `LAST_ADMIN` for the last administrator (and when demoting it)                                                          |

`POST /api/setup` answers 400 `ALREADY_SET_UP` as soon as an account exists.

### Server

| Method and path    | Answer                                                     |
| ------------------ | ---------------------------------------------------------- |
| `GET /api/health`  | `{ "status": "ok" }`                                       |
| `GET /api/version` | `{ "version": "…", "protocolVersion": 1, "update": null }` |

`GET /api/settings/server` → `{ "port", "savedPort", "file", "portFromEnvironment" }`: running
port, port saved in `server.env` (`null` when none), path of the file, and whether an environment
variable sets the port. `PUT /api/settings/server` `{ "port": 1…65535 }` saves it for the next
start and gives the same answer.

### Sources

A Source returned by the API holds its settings, `secrets` (each secret field is `"••••"` when
stored, `""` otherwise: **never the value**), `state` (polling state) and `canLogin` (a login
window is possible).

| Method and path                | Body / answer                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `GET /api/sources`             | List                                                                            |
| `POST /api/sources`            | `{ name, providerId?, config?, enabled?, polling?, profileId? }` → 201          |
| `GET /api/sources/:id`         | Source                                                                          |
| `PUT /api/sources/:id`         | Same fields, all optional; a secret sent back as `"••••"` stays unchanged       |
| `DELETE /api/sources/:id`      | 204 (refused while a station uses it)                                           |
| `POST /api/sources/:id/test`   | `{ ok, message }`: one request to the site with the stored settings             |
| `GET /api/sources/:id/status`  | State (`status`, `needsLogin`, `lastError`…) or `null`                          |
| `GET /api/sources/:id/tables`  | Tables of the round: `{ pairingId, table, p1, p2, bye, featured }`              |
| `POST /api/sources/:id/login`  | 202; the window opens on the server PC, the result comes by WebSocket (`login`) |
| `POST /api/sources/:id/logout` | 204: forgets the cookie and the browser profile                                 |

### Stations

| Method and path                 | Body / answer                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------- |
| `GET /api/stations`             | List                                                                            |
| `POST /api/stations`            | `{ name, sourceId }` → 201 `{ station, token }`                                 |
| `GET /api/stations/:id`         | Station (without token)                                                         |
| `PUT /api/stations/:id`         | `{ name?, sourceId?, templates? }`; `null` restores a built-in line template    |
| `DELETE /api/stations/:id`      | 204                                                                             |
| `POST /api/stations/:id/token`  | `{ token }`: new token, plugins connected with the old one are disconnected     |
| `GET /api/stations/:id/state`   | `{ slots, prompts }`                                                            |
| `POST /api/stations/:id/manual` | Switches the displayed fields to manual with their current value ("all manual") |

The token of a station is only given at creation and regeneration, never by a `GET`.

### Slots

| Method and path                               | Body / answer                                         |
| --------------------------------------------- | ----------------------------------------------------- |
| `POST` or `PUT /api/stations/:id/slots/:slot` | `{ label?, target?, onNewRound?, locked? }` → station |
| `PUT /api/stations/:id/slots/:slot/target`    | `{ target }` → station; existing slot only            |
| `DELETE /api/stations/:id/slots/:slot`        | Station                                               |
| `POST /api/stations/:id/slots/:slot/lock`     | "On air": values frozen                               |
| `POST /api/stations/:id/slots/:slot/unlock`   | End of the freeze                                     |

`target`: `{ "kind": "featured", "n": 1 }` (featured match 1 to 3) or
`{ "kind": "table", "table": "12" }` (see [`FIELDS.md`](FIELDS.md)). A field left out of the body
keeps its value.

### Fields

| Method and path                                | Body / answer                                                                                                                                                                                                               |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/stations/:id/fields?lang=`           | Catalogue: `{ id, label, slotId, value, apiValue, config }` per field; `apiValue` is the site value, `?lang=fr` or `en` gives the labels in another language than the server's                                              |
| `GET /api/stations/:id/fields/:field`          | Displayed raw text (`text/plain`), handy for tests                                                                                                                                                                          |
| `PATCH /api/stations/:id/fields/:field`        | Settings of one level (`mode`, `defaultValue`, `fallback`…): the keys given replace theirs, a `null` key is removed, the others are kept; a `null` body removes the level. `:field` can be a field without slot (`p1.name`) |
| `PUT /api/stations/:id/fields/:field/value`    | `{ text }`: manual value                                                                                                                                                                                                    |
| `DELETE /api/stations/:id/fields/:field/value` | Back to the previous setting                                                                                                                                                                                                |
| `POST /api/stations/:id/fields/:field/answer`  | `{ text }`: answer to an input request → 204                                                                                                                                                                                |

### Profiles

| Method and path         | Answer                                          |
| ----------------------- | ----------------------------------------------- |
| `GET /api/profiles`     | List; `name` is the name in the server language |
| `GET /api/profiles/:id` | Profile                                         |

## 3. WebSocket `/ws`

Every message is a JSON object with a `type`. Protocol version: **1** (`PROTOCOL_VERSION` in
`packages/shared`).

### Connection

The client first sends `hello`:

```json
{
  "type": "hello",
  "role": "plugin",
  "protocolVersion": 1,
  "stationId": "table-1",
  "token": "<station token>",
  "subscribe": ["slot.A.p1.name", "slot.A.p1.life"]
}
```

| Field       | Plugin                                                             | Dock                                                      |
| ----------- | ------------------------------------------------------------------ | --------------------------------------------------------- |
| `stationId` | Required                                                           | Optional: station whose values, prompts and slots it gets |
| `token`     | Station token                                                      | Session from `POST /api/login` (when accounts exist)      |
| `subscribe` | `"all"` (default) or a list of fields                              | Ignored: the dock gets everything                         |
| `language`  | `fr` or `en`: labels of the `catalog` (server language by default) | Ignored                                                   |

The server answers `welcome`, then:

- **dock**: `account` (its rights), `stations`, one `sourceStatus` per Source, then the `snapshot` of the chosen station
  (with `prompts` and `slots`);
- **plugin**: `snapshot` (values of the subscribed fields only), then `catalog` (fields of the
  station).

Afterwards, only the changes are sent.

The OBS plugin of this repository sends `subscribe: "all"` and the language of OBS (see
[`PLUGIN.md`](PLUGIN.md)).

### Server messages

| `type`         | Recipients                  | Contents                                                                                                                            |
| -------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `welcome`      | all                         | `serverVersion`, `protocolVersion`                                                                                                  |
| `snapshot`     | all                         | `stationId`, `values`; dock: `prompts`, `slots`, `apiValues`                                                                        |
| `catalog`      | plugin                      | `stationId`, `fields`: `{ id, label, slotId }` of each field of the station; sent again when the list changes (slots, game profile) |
| `values`       | plugin, dock of the station | `stationId`, `values`: only the fields that changed                                                                                 |
| `apiValues`    | dock of the station         | `stationId`, `values`: site values that changed (`null`: none)                                                                      |
| `prompt`       | dock of the station         | `stationId`, `prompt`: input asked of the operator                                                                                  |
| `promptClosed` | dock of the station         | `stationId`, `prompt`: request no longer needed                                                                                     |
| `slots`        | dock of the station         | `stationId`, `slots`: match followed by each slot                                                                                   |
| `stations`     | docks                       | `stations`: updated list                                                                                                            |
| `sourceStatus` | docks                       | `sourceId`, `state`                                                                                                                 |
| `login`        | docks                       | `sourceId`, `result`: `{ ok, message }` or `{ ok: false, reason, message }`; never the cookie                                       |
| `ping`, `pong` | all                         | Keep-alive                                                                                                                          |
| `account`      | docks                       | `account`: answer of `GET /api/me`; sent again whenever the accounts change (new role…)                                             |
| `error`        | all                         | `code`, `message`                                                                                                                   |

A value (`values`, `snapshot`) has the shape `{ text, origin, updatedAt }`: `text` is the string
to display, `origin` where it comes from (`api`, `manual`, `last_known`… see
[`FIELDS.md`](FIELDS.md)), `updatedAt` since when it is displayed.

### Keep-alive

The server sends `ping` every 10 s; a client that sent nothing since the previous ping is
disconnected. The client answers `pong` (any message counts). It can also send `ping`: the
server answers `pong`. After a disconnection, the client reconnects and sends `hello` again: the
`snapshot` gives it the full state back.

### Errors

| `code`              | Close code                       | Case                                                                                                      |
| ------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `BAD_MESSAGE`       | 4400 before `welcome`, else none | Invalid JSON, unknown `type`, invalid field                                                               |
| `HELLO_REQUIRED`    | 4400                             | Another message than `hello` (or `ping`) before `welcome`                                                 |
| `AUTH_FAILED`       | 4401                             | Wrong station token or dock session; plugin: also unknown station; dock: session closed (logout, account) |
| `STATION_NOT_FOUND` | 4404                             | Dock: unknown station; all: station removed while connected                                               |
| `TOKEN_CHANGED`     | 4409                             | Token regenerated: the plugin must use the new one                                                        |
| `AUTH_REQUIRED`     | 4403                             | Open dock, without a session, when a first account was just created: reconnect with a session             |
| `PROTOCOL_VERSION`  | 4426                             | Different versions: update the plugin or the server                                                       |

A client must not reconnect in a loop after 4401, 4409 or 4426: a user action is needed (new
token, update).

## 4. Security

- The cookies and secrets of the Sources never leave the server (`"••••"` in the API, nothing in
  the `login` message).
- Tokens and passwords are compared in constant time; the server does not log requests (they
  carry the session or the token).
- On a local network, create accounts (**Users** page of the dock). A station token only gives
  read access to the values of that station.
- A closed session (logout, account removed, password changed) closes at once the WebSocket
  connections of the docks using it (4401 `AUTH_FAILED`); a dock whose role changes is told at
  once (`account`).
- A web page of another site open on the server PC cannot drive it: any request whose `Origin`
  header is not the server itself is refused (403 `FORBIDDEN_ORIGIN`), and so is a `Host` header
  that is neither an IP address, nor `localhost`, nor this PC's name, nor a name from
  `TEXTE_DISTANT_ALLOWED_HOSTS` (403 `FORBIDDEN_HOST`, against DNS rebinding). OBS and `curl` send
  no `Origin`.
- Authentication is decided on the matched route, never on the raw URL (an encoded path such as
  `/%61pi/…` does not bypass the accounts).
