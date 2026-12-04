# Installing the server

🇫🇷 [Version française](../INSTALL.md)

The server reads the pairing site and serves the dock; it runs on a PC of the network (often the
OBS one). The files are published in the
[GitHub Releases](https://github.com/Arslack/GetpairdOBSPlugin/releases) of the project, with the
OBS plugin (see [`PLUGIN.md`](PLUGIN.md)). The server and the plugin of a same Release go
together.

Two forms per system, to choose from:

| File of the Release                                | Form                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| `texte-distant-server-X.Y.Z-windows-x64-setup.exe` | **Windows installer**: shortcuts, start when the session opens            |
| `texte-distant-server_X.Y.Z_amd64.deb`             | **Ubuntu/Debian package**: `texte-distant` command, systemd service       |
| `texte-distant-server-X.Y.Z-windows-x64.zip`       | **Windows portable**: one `texte-distant.exe` executable, no installation |
| `texte-distant-server-X.Y.Z-linux-x64.tar.gz`      | **Linux portable**: one `texte-distant` executable, no installation       |

Both forms contain Node.js: nothing else to install. To **Log in** to getpaird (see
[`SOURCES.md`](SOURCES.md)), Chrome, Edge or Chromium must be installed. `SHA256SUMS.txt` gives
the checksum of each file.

## 1. Windows

### Installer

1. Run `texte-distant-server-X.Y.Z-windows-x64-setup.exe`. Windows may warn that the publisher
   is unknown (unsigned file): **More info → Run anyway**.
2. It installs for the current user, without administrator rights
   (`%LOCALAPPDATA%\Programs\Texte distant`).
3. Options: **Start the server when the Windows session opens** (checked), desktop icons.
4. The Start menu holds **Texte distant (server)** and **Texte distant (dock)**, which opens
   `http://127.0.0.1:8787/dock/` in the browser.

The server runs in a minimised console window: closing it stops the server. Open to the network
(`TEXTE_DISTANT_HOST=0.0.0.0`, see [§3](#3-settings)), it makes Windows ask to allow Node.js:
accept for private networks.

Uninstall: **Settings → Apps → Texte distant**. The data folder (`%APPDATA%\TexteDistant`) is
kept.

### Portable

Unzip the `.zip` and run `texte-distant\texte-distant.exe`. Keep the `dock` and `profiles`
folders next to the executable.

## 2. Linux (Ubuntu 24.04, Debian 12)

### `.deb` package

```bash
sudo apt install ./texte-distant-server_X.Y.Z_amd64.deb
systemctl --user enable --now texte-distant
```

The service is a systemd **user service**: it starts with the desktop session, so that the
**Log in** window opens on the screen. The data is in `~/.local/share/texte-distant`. The
application menu holds **Texte distant (dock)**.

```bash
systemctl --user status texte-distant      # status
journalctl --user -u texte-distant -f      # log
systemctl --user disable --now texte-distant
```

Without the service: the `texte-distant` command starts the server in the terminal.

### Portable

```bash
tar -xzf texte-distant-server-X.Y.Z-linux-x64.tar.gz
./texte-distant/texte-distant
```

## 3. Settings

The server reads the environment variables, or else the **`server.env`** file of its data folder
(one `NAME=value` line per setting of the table below, `#` for a comment; other names are
ignored). When it starts, it shows its data folder
and, if there is one, the settings file read.

| System  | Data folder                                                        |
| ------- | ------------------------------------------------------------------ |
| Windows | `%APPDATA%\TexteDistant`                                           |
| Linux   | `~/.local/share/texte-distant` (or `$XDG_DATA_HOME/texte-distant`) |
| macOS   | `~/Library/Application Support/TexteDistant`                       |

Example of `server.env`:

```ini
# Server reachable from the other PCs of the network, protected dock
TEXTE_DISTANT_HOST=0.0.0.0
TEXTE_DISTANT_DOCK_PASSWORD=a-password
TEXTE_DISTANT_PORT=8787
```

| Setting                       | Effect                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `TEXTE_DISTANT_PORT`          | port (8787 by default)                                                         |
| `TEXTE_DISTANT_HOST`          | listening address: `127.0.0.1` (this PC, default) or `0.0.0.0` (local network) |
| `TEXTE_DISTANT_DOCK_PASSWORD` | password of the dock (advised as soon as the server is open to the network)    |
| `TEXTE_DISTANT_ALLOWED_HOSTS` | server names accepted besides IP addresses (`pc-obs,control.local`)            |
| `TEXTE_DISTANT_LANG`          | `fr` or `en`: language of the server                                           |
| `TEXTE_DISTANT_BROWSER`       | browser of the **Log in** window (path of Chrome, Edge or Chromium)            |
| `TEXTE_DISTANT_UPDATE_CHECK`  | `on` (default) or `off`: looking for a new version                             |
| `TEXTE_DISTANT_DATA_DIR`      | other data folder (environment variable only)                                  |

> 🔒 `server.env` may hold the password of the dock: it stays in the data folder, never in the
> repository. Cookies and tokens are in `secrets.json`, encrypted.

After a change, restart the server (`systemctl --user restart texte-distant` on Linux, close then
start **Texte distant (server)** again on Windows). If the port changes, the **Texte distant
(dock)** shortcut still opens port 8787: use the new address.

## 4. Updates

When it starts, then twice a day, the server looks at the latest GitHub Release (pre-releases are
ignored). If it is newer, the console says so and the dock shows a banner: **Download** opens
the page of the Release, **Ignore this version** hides the banner in this browser. Updating stays
manual: install the new version over the old one (installer, `sudo apt install ./….deb`, or
replace the portable folder); the data is kept. Update the OBS plugin at the same time.

Without Internet access, the check fails silently and tries again a few minutes later; `TEXTE_DISTANT_UPDATE_CHECK=off` turns it off.

## 5. From the sources

To develop, or on another system: Node.js 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm build
pnpm --filter @texte-distant/server start
```

Building the packages of the current system (`release/` folder):

```bash
pnpm build
node packaging/build-server.js      # release/server/app and release/server/portable
packaging/linux/build-deb.sh        # Linux: release/texte-distant-server_X.Y.Z_amd64.deb
```

On Windows, the installer is built with Inno Setup 6:
`iscc /DAppVersion=X.Y.Z packaging\windows\texte-distant.iss`. See
[`packaging/README.md`](../../packaging/README.md) and, to publish a version,
[`CONTRIBUTING.en.md`](../../CONTRIBUTING.en.md#publishing-a-version).

## 6. Manual check

To do on a real Windows and a real Ubuntu before a release (the CI builds the packages and starts
each form with `--version`, but does not install them):

- [ ] Windows: the installer opens in French and in English, installs without administrator
      rights; **Texte distant (server)** starts, **Texte distant (dock)** opens the dock.
- [ ] Windows: with **Start the server when the Windows session opens**, the server runs after
      logging in again (minimised window); uninstalling stops it and keeps
      `%APPDATA%\TexteDistant`.
- [ ] Windows: a new version installs over the old one, server running or not.
- [ ] Ubuntu: `sudo apt install ./….deb`, `systemctl --user enable --now texte-distant`, dock
      reachable; **Log in** opens the browser window on the desktop.
- [ ] Portables (`.zip`, `.tar.gz`): the executable starts and serves the dock.
- [ ] `server.env`: a changed port is taken into account on restart and shown in the console.
- [ ] Newer release published: the dock banner shows, **Ignore this version** hides it.
