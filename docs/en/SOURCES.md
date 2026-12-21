# Sources, storage and browser login

🇫🇷 [Version française](../SOURCES.md)

## Data folder

| System  | Default folder                                                     |
| ------- | ------------------------------------------------------------------ |
| Windows | `%APPDATA%\TexteDistant`                                           |
| Linux   | `~/.local/share/texte-distant` (or `$XDG_DATA_HOME/texte-distant`) |
| macOS   | `~/Library/Application Support/TexteDistant`                       |

Can be changed with the `TEXTE_DISTANT_DATA_DIR` variable (or `--data-dir` for the `cli` command).

| File                         | Contents                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `config.json`                | Sources (name, type, URL, intervals) and stations, without any secret; `config.vN.json`: copy kept before a format update |
| `state.json`                 | Last values and targets of each station, used again on restart                                                            |
| `secrets.json`               | Cookies of the Sources and tokens of the stations, **encrypted** (AES-256-GCM)                                            |
| `users.json`                 | Dock accounts: names, roles, hashed passwords (scrypt), sessions (mode 600 on Linux)                                      |
| `secret.key`                 | Encryption key, generated on first start (mode 600 on Linux)                                                              |
| `browser-profiles/<source>/` | Profile of the login browser (holds the getpaird session)                                                                 |
| `server.env`                 | Settings of the server, optional (see [`INSTALL.md`](INSTALL.md#3-settings))                                              |

⚠️ `secret.key`, `secrets.json` and `browser-profiles/` give access to the getpaird account:
never share them. Without `secret.key`, `secrets.json` cannot be read.

## `cli` commands

The dock does all of this; the `cli` command (from the sources) is for trials and scripts.

```bash
pnpm --filter @texte-distant/server cli sources
pnpm --filter @texte-distant/server cli add "Saturday tournament" https://getpaird.io/overlay/<token>/data
pnpm --filter @texte-distant/server cli add "Rehearsal" fixtures/getpaird/round-active-life.json
pnpm --filter @texte-distant/server cli login "Saturday tournament"
pnpm --filter @texte-distant/server cli poll "Saturday tournament"
pnpm --filter @texte-distant/server cli logout "Saturday tournament"
pnpm --filter @texte-distant/server cli remove "Saturday tournament"
```

A cookie pasted by hand can be given to `add` through the `GETPAIRD_COOKIE` variable.

## Language

Messages, the `cli` command and the field labels exist in **French** and **English**.
The language is chosen at start-up:

1. the `TEXTE_DISTANT_LANG` variable (`fr` or `en`);
2. otherwise the system language (`LC_ALL`, `LC_MESSAGES`, `LANG`, then the Windows/macOS language);
3. otherwise French.

```bash
TEXTE_DISTANT_LANG=en pnpm --filter @texte-distant/server cli sources
```

On Windows (PowerShell): `$env:TEXTE_DISTANT_LANG = "en"` before the command.
Data coming from the site (tournament name, round label…) is never translated.

## Polling

- Every 0.5 s while a round is running, every 5 s otherwise (adjustable per Source, minimum 0.25 s).
- After an error: 1 s, 2 s, 4 s then 5 s at most; `Retry-After` is honoured (429).
- “Login required”: one attempt every 30 s.
- Status: `STARTING`, `OK`, `DEGRADED` (≥ 3 failures), `DOWN` (no success for 10 s), `STOPPED`.
- The timer is recomputed every second, even during an outage.

## Manual test checklist — browser login

To redo after any change to `packages/server/src/browser/` (not covered by the automated tests):

1. `cli add` with a real overlay URL, without cookie.
2. `cli login`: a Chrome window (or Edge if Chrome is missing) opens on getpaird; log in → the window closes by itself and the command prints “Connection successful”.
3. `cli poll`: status `OK`, timer and slots shown.
4. Run `cli login` again then close the window without logging in → “The window was closed…”.
5. Simulate an expired cookie (change the cookie through `GETPAIRD_COOKIE` + new Source, or wait for it to expire) during `cli poll` → silent renewal: “Connection successful” without a window, then `OK`.
6. `cli logout` → the `browser-profiles/<source>` folder disappears.
7. On Linux: same scenario with Chromium (`TEXTE_DISTANT_BROWSER` if needed).

The messages above are the English ones (`TEXTE_DISTANT_LANG=en`); in French they read
« Connexion réussie », « La fenêtre a été fermée… ».
