# User guide

🇫🇷 [Version française](../USAGE.md)

This guide shows how to set up a tournament and drive the texts during the live show with the web
dock. The server reads the pairing site, the dock shows and corrects the values, and the OBS
plugin displays them in the scenes (see [§6](#6-show-the-texts-in-obs)). The installation is
described in [`INSTALL.md`](INSTALL.md).

The player names in the screenshots are made up.

## Contents

1. [Start the server](#1-start-the-server)
2. [Open the dock](#2-open-the-dock)
3. [Add a Source](#3-add-a-source)
4. [Create a station and its slots](#4-create-a-station-and-its-slots)
5. [Drive the live show](#5-drive-the-live-show)
6. [Show the texts in OBS](#6-show-the-texts-in-obs)
7. [Profiles and Settings](#7-profiles-and-settings)
8. [Troubleshooting](#8-troubleshooting)

## 1. Start the server

Installed server (see [`INSTALL.md`](INSTALL.md)): Start menu **Texte distant (server)** on
Windows (or automatic start when the session opens), `systemctl --user start texte-distant` on
Linux.

From the sources: Node.js 22 or newer and pnpm 10 (`corepack enable`), then in the project
folder:

```bash
pnpm install
pnpm build
pnpm --filter @texte-distant/server start
```

The server prints the dock address: `http://127.0.0.1:8787/dock/`. It keeps its configuration in a
data folder (see [`SOURCES.md`](SOURCES.md#data-folder)): Sources, stations and settings are kept
from one run to the next.

Useful settings (environment variables or `server.env` file, details in
[`INSTALL.md`](INSTALL.md#3-settings)):

| Variable                      | Effect                                                                  |
| ----------------------------- | ----------------------------------------------------------------------- |
| `TEXTE_DISTANT_LANG`          | `fr` or `en`: language of the server and of the default texts           |
| `TEXTE_DISTANT_DOCK_PASSWORD` | protects the dock with a password                                       |
| `TEXTE_DISTANT_HOST`          | listening address (`0.0.0.0` for a dock on another PC, with a password) |
| `TEXTE_DISTANT_PORT`          | port (8787 by default)                                                  |

## 2. Open the dock

- **In a browser**: open `http://127.0.0.1:8787/dock/`.
- **In OBS**: the plugin adds the dock by itself (see [§6](#6-show-the-texts-in-obs)); without
  the plugin, **Docks → Custom Browser Docks**, name "Texte distant", URL above. The dock adapts to
  a narrow width (see [§5.6](#56-narrow-dock-in-obs)).

The top bar leads to the **Live**, **Sources**, **Stations**, **Profiles** and **Settings** pages.
The dot on the right is green when the dock is connected to the server.

If the server has a password, the dock asks for it the first time, then keeps the session in the
browser.

## 3. Add a Source

A **Source** is a tournament read from the pairing site. In **Sources**, click **New Source**:

![Form of a new Source](../images/en/sources.png)

1. **Name**: anything, for instance the name of the tournament.
2. **Mode**: **Live (overlay URL)** for a real tournament. The **Replay** mode reads a saved JSON
   file again, to practise or to try a layout.
3. **Overlay URL**: the address getpaird gives for the overlay of the tournament, of the form
   `https://getpaird.io/overlay/<token>/data`.
4. **Session cookie**: usually left empty. If getpaird asks you to log in, save the Source then use
   **Log in** (see [§8](#8-troubleshooting)).
5. **Intervals**: how often the site is polled during a round (500 ms) and outside rounds (5 s).
6. **Game profile**: **Automatic** picks the profile from the game of the tournament (Magic in V1).
7. **Save**, then **Test the connection**: the result shows at the bottom of the page.

The Source then shows in the list with its state: **Online** (green dot), **Unstable**, **Down** or
**Stopped**, and the age of the last answer from the site.

> 🔒 The overlay URL and the cookie give access to the tournament: do not share them. The server
> keeps them encrypted and never sends them back to the dock (shown as `••••`).

## 4. Create a station and its slots

A **station** is one OBS (or one scene) displaying texts. In **Stations**, type a name, choose the
Source and click **New station**.

![Stations page with the token and two slots](../images/en/stations.png)

- **Station token**: shown only once, with the server address and the station id. These three
  values link the OBS plugin to the station (see [§6](#6-show-the-texts-in-obs)): copy them and
  keep the token somewhere safe. **New token** creates another one and disconnects the old one.
- **Slots (followed matches)**: each slot follows one match. **Add a slot**:
  - **Id** (A, B…) and **Display name** (e.g. "Feature match");
  - **Follow** a **Featured match** (1, 2 or 3, chosen by the organiser on getpaird) or a **Table
    number**;
  - **On each new round**: **Keep the same table number** or **Ask which table to follow** (the
    dock asks at each round).
- **Line templates of the lists**: the shape of the pairing and standings lines (see
  [`FIELDS.md`](FIELDS.md)). Empty = default template.

## 5. Drive the live show

The **Live** page shows everything the station chosen at the top will display.

![Live page](../images/en/direct.png)

### 5.1 Reading a field

Each row is a field (one OBS text):

| Column           | Role                                                                              |
| ---------------- | --------------------------------------------------------------------------------- |
| **API value**    | what the site gives right now                                                     |
| **Mode**         | **API**, **Forced**, **Required** or **Default** (see below)                      |
| **Manual value** | text used by the **Forced** and **Required** modes                                |
| **Default**      | fallback text                                                                     |
| **When missing** | what to do when the site gives nothing: **Keep the last**, **Default**, **Empty** |
| **Displayed**    | the text actually displayed, followed by its origin                               |

Origins: `site`, `manual`, `default`, `last known` (the site no longer answers), `frozen` (slot on
air), `empty`.

Modes: **API** follows the site; **Forced** always displays the manual value; **Required** follows
the site but asks for a value when both the site and the manual value are empty; **Default** always
displays the default value. Details in [`FIELDS.md`](FIELDS.md).

Every change applies at once: there is nothing to save.

### 5.2 Following a match

Each slot has its card: **Target** changes the followed match (featured match or table of the
round), and "Now following" recalls the table and the players.

![Slot card with a name corrected by hand](../images/en/direct-slot.png)

### 5.3 Correcting a value

Type straight into the **Displayed** column: the field becomes **Forced** with that text (origin
`manual`). The **↺** button gives control back to the site. In the example above, the name of
player 1 is shortened to "Denis M.".

**Switch all to manual** freezes at once the values that come from the site (except the timer,
which keeps running, and the lists): useful when the site shows wrong data during the show. Each
field goes back to the site with its **↺**.

### 5.4 On air

The **On air** button of a slot freezes its values (origin `frozen`) while the match is shown: a
table or round change on the site does not change the screen. Click again to release the slot.
Values forced by hand can still be edited.

### 5.5 Questions from the server

The server asks a question when it needs you:

- **Required value**: a field in **Required** mode is empty on the site (here the archetype of the
  players, which getpaird does not know). Type the value and **Confirm**.

  ![Question for a required value](../images/en/prompt-required.png)

- **New round**: a slot set to **Ask which table to follow** waits for its match. Its values stay
  frozen until you answer.

  ![Choosing the table at a new round](../images/en/prompt-round.png)

**Later** puts the question away in a "1 pending question." banner, to come back to it.

### 5.6 Narrow dock in OBS

In a narrow dock, the table becomes a list: only the displayed values stay visible, **Field
settings** shows the other columns. The dock follows the light or dark theme of the system.

![Narrow dock in dark theme](../images/en/direct-narrow.png)

## 6. Show the texts in OBS

The OBS plugin adds the **Texte distant** source. Installation and details:
[`PLUGIN.md`](PLUGIN.md).

1. Menu **Tools → Texte distant…**: enter the server address, the station id and the token, then
   **Save and connect**. The status becomes "Connected" and the dock shows up in OBS.
2. In a scene, **+ → Texte distant**: choose the **Field** ("Slot A · player 1 · name"…), a
   **Fallback text** and the usual formatting of an OBS text.
3. Every change made in the dock shows in OBS within a second. If the server stops, the texts
   keep their last value and the plugin reconnects by itself.

## 7. Profiles and Settings

- **Profiles**: the loaded game profiles (recognised games, counters per player, field presets).
  Read-only in V1; see [`PROFILES.md`](PROFILES.md).
- **Settings**: dock language (French, English or the browser's), access (password, **Close the
  session**) and versions.

![Settings page](../images/en/settings.png)

## 8. Troubleshooting

| Situation                       | What to do                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| "Server unreachable" banner     | Check that the server is running; the dock reconnects by itself (1 s, 2 s, 5 s then every 10 s)                                             |
| "Login needed" banner           | Click **Log in**: a Chrome (or Edge) window opens on the server PC, log in to getpaird there; the result shows at the bottom of the dock    |
| Source **Unstable** or **Down** | **Test the connection** in Sources; check the URL. During the outage, fields follow their **When missing** rule and the timer keeps running |
| "Target missing from the round" | The followed table does not exist in the round: choose another **Target**                                                                   |
| The dock asks for a password    | It is the one of `TEXTE_DISTANT_DOCK_PASSWORD`                                                                                              |
| "Dock not found" page           | From the sources: run `pnpm build` then reload; installed server: install again (missing `dock` folder)                                     |
| "New version" banner            | **Download** then install over the old version, OBS plugin included (see [`INSTALL.md`](INSTALL.md#4-updates))                              |
| OBS: "Refused by the server"    | Wrong or replaced token: copy the station id and token again in **Tools → Texte distant…** (**New token** if the token is lost)             |
| OBS: empty field list           | Check the status in **Tools → Texte distant…**, then **Refresh the field list** in the source                                               |

See also: [`DOCK.md`](DOCK.md) (how the dock works), [`PLUGIN.md`](PLUGIN.md) (OBS plugin),
[`SOURCES.md`](SOURCES.md) (Sources and login), [`FIELDS.md`](FIELDS.md) (fields and rules).
