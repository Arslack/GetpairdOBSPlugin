# Web dock

🇫🇷 [Version française](../DOCK.md)

The dock is the web page that drives the texts during the stream (PLAN.md §15): it shows the
state of the site and the values displayed by each station, and lets you choose the followed
tables or correct a value by hand. It is served by the server and opens in a browser or in an OBS
dock.

For a step-by-step walkthrough with screenshots, see the [user guide](USAGE.md).

## 1. Opening the dock

1. Installed server ([`INSTALL.md`](INSTALL.md)): **Texte distant (dock)** shortcut. From the
   sources: `pnpm build` once (the dock is built in `packages/dock/dist/browser`), then start the
   server (see [`PROTOCOL.md`](PROTOCOL.md) §1).
2. The server prints the dock address, `http://127.0.0.1:8787/dock/` by default.
3. In OBS: the plugin adds the dock by itself once connected (see [`PLUGIN.md`](PLUGIN.md));
   without the plugin, **Docks → Custom Browser Docks**, name "Texte distant", URL above.

If the dock has not been built, `/dock/` answers an error page saying so.
`TEXTE_DISTANT_DOCK_DIR` serves a dock built elsewhere.

While no account exists, the dock is open to anyone who can reach the server. The **Users** page
creates the first administrator; then every dock asks for a name and a password, and keeps the
session for 30 days in the browser, until "Close the session" (Settings page), the removal of the
account or a change of its password.

| Role              | Can                                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| **Administrator** | Everything: Sources, Stations, Users, server port                                                         |
| **Operator**      | Live page (values, targets, locks, prompts), **Log in** and **Test** a Source, own password, see the rest |

## 2. Pages

| Page         | Content                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Live**     | Station choice, Source state, tournament fields then each slot's, target of each slot, "On air", "Switch all to manual", operator prompts        |
| **Sources**  | Adding and setting up Sources (overlay URL, cookie, replay, intervals, game profile), connection test, "Forget the login"                        |
| **Stations** | Stations and their Source, slots (featured 1/2/3 or table number, behaviour at each round), list line templates, id and token for the OBS plugin |
| **Profiles** | Loaded game profiles (read only in V1)                                                                                                           |
| **Users**    | Dock accounts (administrators): add, role, new password, removal; open dock: creation of the first administrator                                 |
| **Settings** | Dock language (French, English or the browser's), logged-in account, its password, server port (administrators, applied on restart), version     |

The dot at the top right is green while the dock is connected to the server. Otherwise a banner
says so and the dock reconnects by itself (1 s, 2 s, 5 s, then every 10 s).

When the server found a newer version on GitHub, a banner offers **Download** (page of the
Release) or **Ignore this version** (remembered by this browser); see
[`INSTALL.md`](INSTALL.md#4-updates).

### Live page

Each field row shows:

- **API value**: what the site gives;
- **Mode**, **Manual value**, **Default**, **When missing**: the field settings (see
  [`FIELDS.md`](FIELDS.md)); a change applies at once;
- **Displayed**: the text sent to the plugin, with its origin (`site`, `manual`, `default`,
  `last known`, `frozen`, `empty`).

Editing the displayed text sets it by hand; the **↺** button gives control back to the field
settings. On a narrow dock only the displayed values stay visible: **Field settings** shows the
other columns.

When the Source needs a new login, a "Login needed" banner offers **Log in**: a browser window
opens on the server PC (see [`SOURCES.md`](SOURCES.md)). The result is shown at the bottom of the
dock.

Server prompts (empty required value, table to choose at a new round) open in a window; **Later**
moves them to a banner to come back to them.

### Station token

A station token is only shown when the station is created or with **New token**, with the server
address and the station id (the latter stays shown on the station card). The three values are
entered in OBS, menu **Tools → Texte distant…** (see [`PLUGIN.md`](PLUGIN.md)). A new token
disconnects the plugins using the old one: OBS shows "Refused by the server" until the new one is
entered.

## 3. Development

```bash
pnpm --filter @texte-distant/server dev    # server on 127.0.0.1:8787
pnpm --filter @texte-distant/dock start    # dock on http://localhost:4200/dock/
```

`ng serve` forwards `/api` and `/ws` to the server (`packages/dock/proxy.conf.json`): the dock
reloads on every change.

Code layout (`packages/dock/src/app`):

| Folder   | Content                                                                                                                                                                                                                             |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/`  | Services: `api.ts` (REST API), `live.ts` (WebSocket, reconnection, state of the watched station), `i18n.ts` (language), `session.ts`, `notices.ts` (messages at the bottom), `clock.ts`, `format.ts` (pure functions), `storage.ts` |
| `pages/` | One page per route, loaded when first opened; `direct/` holds the field table and the prompt window                                                                                                                                 |
| `ui/`    | Shared components (`source-status.ts`)                                                                                                                                                                                              |

Conventions: standalone components, signals, `OnPush`, zoneless, `td-` prefix; styles in
`src/styles.css` (light and dark themes). Every text comes from
`packages/shared/src/i18n/fr.ts` and `en.ts` (`dock` section). Tests: `*.spec.ts`, run by
`pnpm --filter @texte-distant/dock test`.
