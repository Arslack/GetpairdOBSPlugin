# Architecture

🇫🇷 [Version française](../ARCHITECTURE.md)

Overview of the “Texte distant” code: who does what, how data flows, and where to look to
change something. The details of each part are in the other documents of this folder (see
[`README.md`](README.md)). The reference plan is [`PLAN.md`](../../PLAN.md) (French).

> Status: V1 complete (milestones M0 to M9). The HTTP/WebSocket server runs (see [`PROTOCOL.md`](PROTOCOL.md)),
> serves the web dock (see [`DOCK.md`](DOCK.md)), feeds the OBS plugin (see [`PLUGIN.md`](PLUGIN.md))
> and is installed from the Releases (see [`INSTALL.md`](INSTALL.md), §8 below).
> The `.txt` output planned for M6 is dropped: the texts only go through the plugin
> (moving from the former script: [`MIGRATION.md`](MIGRATION.md)).

## 1. Overview

```
 getpaird (overlay JSON)
        │  HTTP, session cookie
        ▼
 ┌─ packages/server ──────────────────────────────────────────────────────────────────┐
 │                                                                                    │
 │  getpaird provider ──► Poller ──► SourceManager ──────► StationManager             │
 │  (read + normalise)      (1 loop     │  snapshot,       │  for each station:       │
 │                          per Source) │  status, timer   │  slots → followed match  │
 │                                      │  (events)        │  field catalogue         │
 │                     BrowserLogin ◄───┘                  │  extraction → resolver   │
 │                     (Chrome/Edge)                       ▼                          │
 │                                           values that change (event)               │
 │                                                         │                          │
 │  Storage: config.json · secrets.json (encrypted) · state.json · server.env         │
 │           profiles/*.json                                                          │
 └─────────────────────────────────────────────────────────┼──────────────────────────┘
                                                           ▼
                    http/: REST API (/api) + WebSocket (/ws) · `cli` command
                    Angular dock (/dock)  ·  OBS plugin (obs-plugin/)
```

Principles:

- **The server is the single source of truth.** The dock and the plugin only display and
  send settings.
- **A single polling loop per Source**, shared by every station reading it.
- **Only the values that change** are emitted.
- **Business logic in pure functions** (normalisation, timer, extraction, resolver), tested
  without network or clock; the “manager” classes only orchestrate.

## 2. Packages

| Package                                     | Role                                                                                       | Depends on  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------- |
| `packages/shared` (`@texte-distant/shared`) | Common types and zod schemas, error codes, French and English texts, timer, profile choice | zod         |
| `packages/server` (`@texte-distant/server`) | All the logic: providers, polling, storage, stations, resolver, `cli` command              | shared, zod |
| `packages/dock` (`@texte-distant/dock`)     | Angular web dock served on `/dock/`: see [`DOCK.md`](DOCK.md)                              | shared      |

Packages import each other by name (`import … from '@texte-distant/shared'`). The `source`
export condition points these imports to the `.ts` files: TypeScript, Vitest, `tsx`
(`cli` command) and the Angular build need no prior build of `shared`.

### `packages/shared/src`

| File                       | Contents                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `models.ts`                | `TournamentSnapshot`, `Pairing`, `MatchPlayer`, `Standing`: the model common to every site                           |
| `sources.ts`               | `Source` (site + configuration + intervals), `SourceState`, `SourceStatus`                                           |
| `stations.ts`              | `Station`, `Slot`, `SlotTarget` (featured 1/2/3 or table), default line templates per language                       |
| `fields.ts`                | `FieldConfig` (mode, manual and default values, fallback), `FieldValue` (text + origin), field names                 |
| `profiles.ts`              | `GameProfile`, `selectProfile()` (profile from the game), `counterDefault()` (default by format), `localizePreset()` |
| `timer.ts`                 | `computeRoundTimer()`, `formatDuration()` (`mm:ss`), `isRoundRunning()`                                              |
| `errors.ts`                | Provider error codes (`AUTH_REJECTED`, `TIMEOUT`, `HTTP_429`…)                                                       |
| `i18n/fr.ts`, `i18n/en.ts` | **Every** text in French and English (errors, `cli`, labels), same keys                                              |
| `i18n/index.ts`            | Current language (`setLanguage`, `msg`), detection (`detectLanguage`), translatable profile texts (`localize`)       |
| `index.ts`                 | `PROTOCOL_VERSION` and re-export of everything above                                                                 |

Each type is defined by a zod schema (`fooSchema`) and its TypeScript type is inferred from it
(`z.infer`): the JSON files loaded and the messages received from the dock and the plugin are validated
with these same schemas.

### `packages/server/src`

| Folder / file                 | Role                                                                                                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `providers/types.ts`          | Provider contract: `ProviderDefinition`, `ProviderInstance`, `ProviderError`, `ProviderDeps`                                                                                                                                                                      |
| `providers/registry.ts`       | Provider registry; validates the configuration before creating an instance                                                                                                                                                                                        |
| `providers/getpaird/`         | `provider.ts` (HTTP request, errors, replay mode), `normalize.ts` (JSON → `TournamentSnapshot`, pure), `cookies.ts` (cookie input, cookie jar)                                                                                                                    |
| `sources/poller.ts`           | Polling loop of **one** Source: adaptive pace, backoff, `Retry-After`, status `OK`/`DEGRADED`/`DOWN`                                                                                                                                                              |
| `sources/source-manager.ts`   | Creates/updates/removes Sources, runs one `Poller` per enabled Source, recomputes the timers every second, saves renewed cookies, triggers the browser re-login                                                                                                   |
| `browser/`                    | Login to getpaird through a Chrome/Edge window: `find-browser.ts` (find the executable), `launcher.ts` (launch with a dedicated profile), `cdp.ts` (DevTools protocol to read the cookies), `login.ts` (visible or silent login)                                  |
| `profiles/loader.ts`          | Loads and validates `profiles/*.json`                                                                                                                                                                                                                             |
| `stations/station-manager.ts` | Stations and slots: follows the match of each slot, computes every value on each Source event, emits the changes and the input prompts                                                                                                                            |
| `fields/catalog.ts`           | Field list of a station and parsing of an id (`slot.A.p1.life` → slot, player, field)                                                                                                                                                                             |
| `fields/extract.ts`           | Reads the raw value of a field in the snapshot, renders the line templates, reads `raw:<path>` (pure)                                                                                                                                                             |
| `fields/resolve.ts`           | **Resolver**: settings inheritance, then choice of the displayed value and its origin (pure)                                                                                                                                                                      |
| `storage/`                    | `data-dir.ts` (data folder), `settings-file.ts` (`server.env`), `files.ts` (atomic write, write queue), `config-store.ts`, `secret-store.ts` (AES-256-GCM), `state-store.ts` (last values)                                                                        |
| `cli/`                        | Command-line commands: `main.ts` (Sources), `stations.ts` (stations, slots, fields), `inspect.ts` (test a URL or a JSON)                                                                                                                                          |
| `language.ts`                 | Language chosen at start-up (`TEXTE_DISTANT_LANG`, else the system language)                                                                                                                                                                                      |
| `updates.ts`                  | Looks for a new version in the GitHub Releases (at start, then twice a day), shown by `GET /api/version`                                                                                                                                                          |
| `app-files.ts`                | Version and folders of the dock and the profiles: in the repository, or next to the program once packaged                                                                                                                                                         |
| `http/`                       | `app.ts` (Fastify), `api.ts` (REST routes), `ws-hub.ts` (WebSocket: `hello`, sending the changes, ping), `dock-auth.ts` (dock password), `dock-files.ts` (dock files), `settings.ts` (address, port), `errors.ts` (JSON errors); see [`PROTOCOL.md`](PROTOCOL.md) |
| `index.ts`                    | Server entry point: reads `server.env`, opens the storage, starts the managers, then listens (`127.0.0.1:8787` by default)                                                                                                                                        |

## 3. Journey of a value

Example: showing the life total of player 1 at table 12 (`slot.A.p1.life`).

1. **Polling** — the Source's `Poller` calls `GetpairdInstance.fetch()` every 0.5 s
   during a round (5 s otherwise). The provider sends the request with the cookie of the cookie jar,
   detects errors (401/403, redirect to `/login`, non-JSON response, timeout…) and throws a
   `ProviderError` with a code and a message in the chosen language.
2. **Normalisation** — `normalizeGetpaird()` turns the response into a `TournamentSnapshot`:
   the life totals of `life["pairing:<id>"]` become `p1.counters.life`. A missing or badly typed
   value becomes empty instead of failing the whole response; the original JSON stays in
   `snapshot.raw`.
3. **Internal broadcast** — the `SourceManager` keeps the last snapshot and emits `snapshot`.
   Every second it recomputes the timer (`computeRoundTimer`) and emits `timer`, even without a new
   response. Changes of the Source status emit `state`.
4. **Match tracking** — the `StationManager` receives the event, finds for every station of this
   Source the match followed by each slot (`findSlotPairing`: featured 1/2/3 or table number)
   and handles new rounds (keep the table or ask for a choice).
5. **Extraction** — `extractValue('slot.A.p1.life', ctx)` reads `17` in the snapshot
   (or `null` if the data is missing).
6. **Resolution** — `effectiveConfig()` combines the profile preset (`p1.life`, in the current
   language), the station setting and the slot setting; `resolveField()` chooses the displayed text
   according to the mode, the Source status, the “on air” lock and the last value, and gives it an origin
   (`api`, `manual`, `last_known`…).
7. **Emission** — only the values whose text or origin changed are emitted
   (`values` event). The last values are written to `state.json` (at most every 5 s).
8. **Display** — they go through WebSocket to the dock and the OBS plugin, where each
   "Texte distant" source shows one field (`cli fields` prints them too).

## 4. Design choices

### Dependency injection

Everything touching the outside world is passed as a parameter (`deps`): `fetch`, file reading,
clock (`now`), browser launcher, stores. Tests replace these dependencies with fake ones: no test
makes a network call, opens a browser or really waits.

### Events

`SourceManager` and `StationManager` extend a typed `EventEmitter`. The `WsHub` (`http/ws-hub.ts`)
subscribes to these events and forwards them over WebSocket:

| Emitter          | Events                                                                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `SourceManager`  | `sources` (list changed), `snapshot`, `state`, `timer`, `login`                                                                           |
| `StationManager` | `stations`, `values` (only the changes), `prompt` (input requested), `promptClosed` (prompt closed), `slots`, `token` (token regenerated) |

### Robustness

- The poller never sends two requests at once for a Source; it slows down after errors
  (1 s, 2 s, 4 s, then 5 s) and honours `Retry-After`.
- A site outage erases nothing: the timer keeps running, the fields follow their fallback rule
  (by default, keep the last value).
- Files are written **atomically** (temporary file then rename) and the writes of one file go
  through a queue (`SerialQueue`) so that they never overlap.
- Unreadable `state.json` → just a warning, the values are rebuilt from the site.

### Security

- The secret fields of a provider (`secretFields`, e.g. the getpaird cookie) are automatically
  split from the configuration: `config.json` contains none, they go to the encrypted
  `secrets.json` (AES-256-GCM, `secret.key` generated on first start, mode 600 on Linux).
  The station tokens are stored there too.
- The browser login uses a **dedicated profile per Source** (`browser-profiles/<source>/`),
  never the user's personal profile.
- No secret is ever logged; the cookie is given to the `cli` through an environment variable,
  never as an argument.

### Languages

Code and comments are in English. Every text seen by the user exists in **French**
(`packages/shared/src/i18n/fr.ts`, reference language) and **English** (`en.ts`): the `Messages`
type forces both files to have the same keys, and a test checks it.

- The code reads the texts through `msg` (`msg.cli.removed`, `msg.provider.timeout(site, 15)`),
  which follows the current language chosen at start-up (`setLanguage`). The error messages of the
  zod schemas are also computed when used (`{ error: () => msg.… }`).
- Game profiles may give one text per language (`{ "fr": "points de vie", "en": "life" }`),
  read with `localize()`.
- The default line templates depend on the language (`DEFAULT_TEMPLATES.fr` / `.en`); a station
  only stores the templates that were changed (`templatesFor()` fills in the rest).
- The dock speaks the language chosen in its Settings, else the browser's; it asks the server for
  the labels in that language (`?lang=`).
- The documentation exists in both languages: `docs/` (French) and `docs/en/` (English).

Adding a language: an `i18n/<code>.ts` file typed `Messages`, added to `LANGUAGES` and `MESSAGES`
(`i18n/index.ts`) and to `DEFAULT_TEMPLATES`, then a `<code>` key in the translated profile texts.

## 5. Extensibility

| Add…               | Where                                                                                                                                 | Guide                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| a pairing site     | `packages/server/src/providers/<site>/` + `registry.ts`                                                                               | [`PROVIDERS.md`](PROVIDERS.md) |
| a game (TCG)       | a `profiles/<game>.json` file                                                                                                         | [`PROFILES.md`](PROFILES.md)   |
| a field            | `packages/shared/src/fields.ts` (name), `fields/catalog.ts` (catalogue), `fields/extract.ts` (reading), labels in `fr.ts` and `en.ts` | [`FIELDS.md`](FIELDS.md)       |
| a user-facing text | `packages/shared/src/i18n/fr.ts` **and** `en.ts`                                                                                      | —                              |

Any getpaird JSON field not planned for stays reachable without code through `raw:<path>`.

## 6. Tests and quality

- **Vitest**: `*.test.ts` files next to the code (`shared`, `server`), `*.spec.ts` for the dock.
  Pure functions (normalisation, timer, extraction, resolver, profiles, languages) are tested
  exhaustively; the managers with fake dependencies and a simulated clock.
- **Fixtures**: anonymised getpaird responses in `fixtures/getpaird/`, also usable in replay
  mode (`cli add "Rehearsal" fixtures/getpaird/round-active-life.json`).
- **Not covered automatically**: login with the real browser → manual checklist in
  [`SOURCES.md`](SOURCES.md).
- `pnpm check` (format, lint, types, tests, build) runs in GitHub Actions CI on every pull request;
  `obs-plugin.yml` builds the plugin, `release.yml` the server packages (Windows and Linux, each
  form is started with `--version`) and publishes the Release on a tag.
- **Not covered automatically**: the Windows installer and the systemd service installed for
  real → checklist in [`INSTALL.md`](INSTALL.md#6-manual-check).

## 7. OBS plugin

Code in [`obs-plugin/`](../../obs-plugin/), user guide in [`PLUGIN.md`](PLUGIN.md).

| File (`obs-plugin/src/`) | Role                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `core/`                  | logic without OBS (address, protocol messages, values, versions), tested in `tests/`    |
| `connection.*`           | the single WebSocket connection of the OBS: hello, values, field list, final refusals   |
| `remote-text-source.*`   | `remote_text` source: wraps `text_gdiplus_v3` (Windows) or `text_ft2_source_v2` (Linux) |
| `settings-dialog.*`      | menu **Tools → Texte distant…** (Qt)                                                    |
| `browser-dock.*`         | server dock inside OBS through the obs-browser panel                                    |
| `update-check.*`         | latest GitHub Release when OBS starts                                                   |
| `plugin-main.cpp`        | module loading, menu, OBS events                                                        |

The network thread never touches OBS sources: it stores the values in a `FieldStore` (lock +
version counter); each source compares the counter in `video_tick` and only updates its text
source when its text changed. No exception leaves the network thread.

**WebSocket library: [IXWebSocket](https://github.com/machinezone/IXWebSocket)** (BSD-3). Qt
WebSockets does not come with OBS (neither in obs-deps on Windows nor from the PPA); websocketpp
needs asio and is no longer maintained. IXWebSocket is built with the plugin (`FetchContent`, no
dependency besides TLS), handles reconnection with a growing delay and also provides the HTTP
client of the update check. TLS: mbedTLS from obs-deps on Windows (Windows certificate store),
system OpenSSL on Linux. JSON: [nlohmann/json](https://github.com/nlohmann/json) (MIT).

Differences from the plan (§16): the plugin receives all the values of the station
(`subscribe: "all"`, a few dozen fields) instead of those of the existing sources only, and has no
HTTP polling fallback: the WebSocket reconnection keeps the last values.

## 8. Server delivery

`packaging/build-server.js` bundles the server and its dependencies (Fastify, zod, `shared`) into
a single CommonJS file with esbuild, then makes two forms of it:

- **Embedded Node runtime** (`release/server/app`): `node(.exe)` + `texte-distant.cjs` + `dock/`
  - `profiles/`. It is the content of the Windows installer (Inno Setup,
    `packaging/windows/texte-distant.iss`) and of the `.deb` (`packaging/linux/`, systemd user
    service).
- **Single executable** (`release/server/portable`): the Node binary with the bundle injected
  ([single executable application](https://nodejs.org/api/single-executable-applications.html)),
  for the portable archives.

The bundle gets its version and its folder from an esbuild banner (`TEXTE_DISTANT_BUNDLE`);
`app-files.ts` derives the `dock/` and `profiles/` folders from it. There is no native module: the
same script serves on Windows and on Linux, each on its own system (CI `release.yml`).

A `vX.Y.Z` tag starts `release.yml`: check of the versions and of the CHANGELOG
(`scripts/release-version.js`), server packages, plugin (`obs-plugin.yml` reused), then
publication of the Release. The server (`updates.ts`) and the plugin read the latest Release to
offer the update. Releases are never replaced (`gh release create` refuses a tag already
published): each one keeps its packages for going back, and `config-store.ts` keeps a copy of
`config.json` before migrating it (`config.vN.json`).

The dock shortcuts hold no port: `texte-distant --open-dock` (`open-dock.ts`) reads the settings
and opens `http://127.0.0.1:<port>/dock/`. The port is written in `server.env` by the Windows
installer or by the dock (`GET`/`PUT /api/settings/server`).

The OBS plugin has its own Windows installer (`packaging/windows/texte-distant-obs-plugin.iss`),
separate from the server one: it writes into `C:\ProgramData\obs-studio\plugins`, hence with
administrator rights, whereas the server installs without them. The Windows job of
`obs-plugin.yml` builds it after `cmake --install`.

Departures from the plan (§17): no Docker image nor `online` mode in V1 (moved to V2); the `.deb`
installs a **user** service (the getpaird login window must open on the desktop) with the data in
`~/.local/share/texte-distant`.

## 9. Coming next

| Milestone | Addition to the architecture                                  |
| --------- | ------------------------------------------------------------- |
| V2        | Online mode (accounts, HTTPS), Docker image, one-click update |
