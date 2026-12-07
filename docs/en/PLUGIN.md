# OBS plugin

🇫🇷 [Version française](../PLUGIN.md)

The plugin adds a **Texte distant** source to OBS: a text whose value comes from the server
(a player name, life points, the timer…). The formatting is the one of the OBS text source (font,
colour, outline, alignment); only the content is driven. It connects to the server with the token
of a station (see [`FIELDS.md`](FIELDS.md)) and adds the server dock to OBS.

Code: [`obs-plugin/`](../../obs-plugin/) (C++17, Qt 6, from
[obs-plugintemplate](https://github.com/obsproject/obs-plugintemplate)), GPL-2.0-or-later licence like OBS.

## 1. Installation

Requirements: **OBS 31.1 or newer**, Windows 10/11 64-bit or Ubuntu 24.04 (OBS installed from the
[official PPA](https://launchpad.net/~obsproject/+archive/ubuntu/obs-studio)). The OBS Flatpak is
not supported.

The packages are in the [GitHub Releases](https://github.com/Arslack/GetpairdOBSPlugin/releases),
with the server of the same version (see [`INSTALL.md`](INSTALL.md)):
`texte-distant-obs-plugin-X.Y.Z-windows-x64-setup.exe` (installer),
`texte-distant-obs-plugin-X.Y.Z-windows-x64.zip` and `texte-distant-obs-plugin-X.Y.Z-ubuntu-x86_64.deb`.

- **Windows, installer**: run `texte-distant-obs-plugin-X.Y.Z-windows-x64-setup.exe` (administrator
  rights; unsigned file: **More info → Run anyway**). It installs the plugin for every user of the
  PC in `C:\ProgramData\obs-studio\plugins\texte-distant`, offers to close OBS when it is open
  and warns when OBS is missing or older than 31.1. A new version installs over the old one;
  uninstall: **Settings → Apps → Texte distant OBS plugin** (the plugin settings, in the OBS
  configuration, are kept).
- **Windows, archive**: close OBS, copy the `texte-distant` folder of the `.zip` into
  `C:\ProgramData\obs-studio\plugins\` (giving
  `C:\ProgramData\obs-studio\plugins\texte-distant\bin\64bit\texte-distant.dll`), start OBS again.
- **Ubuntu**: `sudo apt install ./texte-distant-obs-plugin-X.Y.Z-ubuntu-x86_64.deb`, then start
  OBS again.

The OBS log (**Help → Log Files**) contains `[texte-distant] plugin loaded`.

## 2. Connecting to the server

1. In the dock, page **Stations**, create the station: the dock shows the **server address**, the
   **station id** and the **token** once.
2. In OBS, menu **Tools → Texte distant…**: enter these three values, then **Save and connect**.
3. The **Status** line becomes "Connected (server x.y.z)".

| Status                     | Meaning                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Not configured             | one of the three values is missing                                                                                                                     |
| Connecting…                | first attempt in progress                                                                                                                              |
| Connected                  | the values come in                                                                                                                                     |
| Disconnected, trying again | server unreachable: new attempt every 1 to 10 s, the texts keep their last value                                                                       |
| Refused by the server      | wrong or replaced token (**New token**), other protocol version: no more automatic attempts, **Save and connect** tries again; a message tells it once |

The address is written `http://127.0.0.1:8787` (same PC), `http://192.168.1.20:8787` (other PC on
the network) or `https://…` (online server); the dock address (`…/dock/`) works too.

> 🔒 The settings are in the OBS configuration folder
> (`plugin_config/texte-distant/settings.json`), token included, like the OBS stream keys. The
> token is never written to the log.

## 3. Adding a text

1. In a scene, **+ → Texte distant**.
2. **Field**: the list of the texts of the station, in the language of OBS ("Tournament · name",
   "Slot A · player 1 · life"…). It comes from the server: if it is empty, check the connection
   then **Refresh the field list**. A field that no longer exists stays chosen, marked
   "(not available)".
3. **Fallback text**: shown while the value is unknown (server never reached since OBS started,
   missing field).
4. **Text formatting**: the usual properties of the OBS text source.

An empty value sent by the server shows an empty text (it is the result of the rules of the field,
see [`FIELDS.md`](FIELDS.md)); the fallback text is only used while the value is unknown.

## 4. Dock in OBS

With **Show the dock of the server in OBS** (checked by default), the plugin adds the
"Texte distant" dock (menu **Docks**) when OBS starts and when the address changes. Without the
browser panel (Linux on Wayland, OBS without obs-browser), **Open the dock in a browser** opens
the same page; otherwise see [`DOCK.md`](DOCK.md).

## 5. Updates

With **Look for a new version when OBS starts** (checked by default), the plugin asks GitHub for
the latest Release of the project. If it is newer: **Download** (page of the Release), **Ignore
this version** or **Later**. Pre-releases are not offered. The server and the plugin share the
same version number: update them together (see [`INSTALL.md`](INSTALL.md#4-updates)).

## 6. How it works

- **One WebSocket connection per OBS** ([IXWebSocket](https://github.com/machinezone/IXWebSocket),
  see [`ARCHITECTURE.md`](ARCHITECTURE.md#7-obs-plugin)), shared by all the sources; it receives
  all the values of the station (`subscribe: "all"`) and the field list (message `catalog`, see
  [`PROTOCOL.md`](PROTOCOL.md)).
- The network thread stores the values; each source reads its own in `video_tick` and only
  updates the text source when the text changed.
- Changing station or server clears the values; a new token keeps them.

## 7. Building

```bash
# Core tests (without OBS)
cmake -S obs-plugin/tests -B build_tests && cmake --build build_tests && ctest --test-dir build_tests
```

```bash
# Ubuntu 24.04: OBS (PPA), Qt 6, OpenSSL
cd obs-plugin
cmake --preset ubuntu-x86_64 && cmake --build --preset ubuntu-x86_64
```

```powershell
# Windows: Visual Studio 2022; OBS, obs-deps and Qt are downloaded as set in buildspec.json
cd obs-plugin
cmake --preset windows-x64; cmake --build --preset windows-x64
```

## 8. Manual check

To do in a real OBS on Windows and on Linux before a release:

- [ ] Windows: the installer opens in French and in English, warns when OBS is missing, offers
      to close an open OBS; the plugin loads after a restart; uninstalling asks to close OBS when
      it is open and removes the `texte-distant` folder; an older version installs over the current one.
- [ ] The plugin loads (log), the menu **Tools → Texte distant…** opens in French and in English
      depending on the OBS language.
- [ ] Right settings → "Connected"; wrong address → "Disconnected", then "Connected" as soon as
      the server starts.
- [ ] Wrong token → "Refused by the server" and a single message; **New token** in the dock →
      the connected OBS is refused.
- [ ] **Texte distant** source: the field list is filled; the text follows the dock within a
      second (manual correction, timer).
- [ ] Formatting (font, colour, outline) kept after restarting OBS.
- [ ] Server stopped: the texts keep their value; reconnects by itself when it starts again.
- [ ] Slot added in the dock: the field list of the source is updated (**Refresh**).
- [ ] Dock added to OBS (Windows, Linux X11); on Wayland, opened in the browser.
- [ ] OBS closes without hanging, server reachable or not.
