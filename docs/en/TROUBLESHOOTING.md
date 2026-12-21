# Troubleshooting, network and FAQ

🇫🇷 [Version française](../TROUBLESHOOTING.md)

## Contents

1. [Indicators and messages](#1-indicators-and-messages)
2. [Network and firewall](#2-network-and-firewall)
3. [Frequently asked questions](#3-frequently-asked-questions)

## 1. Indicators and messages

### Dock

| Situation                         | What to do                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| "Server unreachable" banner       | Check that the server is running; the dock reconnects by itself (1 s, 2 s, 5 s then every 10 s)                                             |
| "Login needed" banner             | Click **Log in**: a Chrome (or Edge) window opens on the server PC, log in to getpaird there; the result shows at the bottom of the dock    |
| Source **Unstable** or **Down**   | **Test the connection** in Sources; check the URL. During the outage, fields follow their **When missing** rule and the timer keeps running |
| "Target missing from the round"   | The followed table does not exist in the round: choose another **Target**                                                                   |
| The dock asks for a name          | Account created by an administrator (**Users** page); forgotten password: see the frequent questions                                        |
| "Dock not found" page             | From the sources: run `pnpm build` then reload; installed server: install again (missing `dock` folder)                                     |
| "New version" banner              | **Download** then install over the old version, OBS plugin included (see [`INSTALL.md`](INSTALL.md#4-updates))                              |
| OBS: "Refused by the server"      | Wrong or replaced token: copy the station id and token again in **Tools → Texte distant…** (**New token** if the token is lost)             |
| "Only administrators can do this" | Session of an operator: ask an administrator                                                                                                |
| OBS: empty field list             | Check the status in **Tools → Texte distant…**, then **Refresh the field list** in the source                                               |

### OBS plugin

The connection status shows in **Tools → Texte distant…** (Not configured, Connecting…,
Connected, Disconnected, Refused by the server): see [`PLUGIN.md`](PLUGIN.md#2-connecting-to-the-server).
The OBS log (**Help → Log Files**) holds the `[texte-distant]` lines; the token is never written
there.

### Server console

| Message                                         | What to do                                                                                                                                      |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| "Port 8787 is already in use"                   | Another Texte distant server already runs (startup shortcut, service): close it, or choose another port ([`INSTALL.md`](INSTALL.md#3-settings)) |
| "Invalid port in TEXTE_DISTANT_PORT"            | Fix `server.env` or the variable: a number between 1 and 65535                                                                                  |
| "Warning: no dock account…"                     | Server open to the network without an account: create the first administrator (**Users** page of the dock)                                      |
| "Dock accounts unreadable"                      | `users.json` damaged: repair it, or delete it then create the accounts again (the server refuses to start so as not to open the dock)           |
| "Server name refused"                           | Open the dock with the IP address of the server, or add this name to `TEXTE_DISTANT_ALLOWED_HOSTS`                                              |
| "Unreadable data file"                          | File damaged or edited by hand in the data folder: fix it, or remove it to start from scratch                                                   |
| "… comes from a newer version of Texte distant" | Going back to an older version: put back the copy named by the message ([`INSTALL.md`](INSTALL.md#going-back-to-an-earlier-version))            |
| Browser error page (dock shortcut)              | Server stopped: start **Texte distant (server)** (or `systemctl --user start texte-distant`), then reload the page                              |

## 2. Network and firewall

- **Everything on one PC** (server, OBS, dock): nothing to open, the server listens on
  `127.0.0.1` (this PC only).
- **OBS or the dock on other PCs**: in `server.env`, `TEXTE_DISTANT_HOST=0.0.0.0`, dock accounts
  (see [`INSTALL.md`](INSTALL.md#3-settings)), then open
  the port of the server (8787 by default) **on the server PC only**; the OBS PCs have nothing to
  open, they connect to the server.
  - Windows: on the first start, Windows asks to allow Node.js (installed server) or
    `texte-distant.exe` (portable version): accept for **private networks**.
    Otherwise, in PowerShell as administrator:
    `New-NetFirewallRule -DisplayName "Texte distant" -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow -Profile Private`
  - Ubuntu (when `ufw` is active): `sudo ufw allow 8787/tcp`
- The other PCs use the **IP address** of the server (`http://192.168.1.20:8787`). A name
  (`http://pc-obs:8787`) must be added to `TEXTE_DISTANT_ALLOWED_HOSTS`: the server refuses
  unknown names to protect itself from malicious web pages.
- The network of the venue must let PCs connect to each other (some "guest" Wi-Fi networks block
  it); a cable or a small router for the production desk is safer.
- Never expose the server on the Internet in V1: the online mode (HTTPS, accounts) comes in V2.

## 3. Frequently asked questions

**Why must the getpaird cookie stay private?** It lets anyone act on getpaird on your behalf. The
server keeps it encrypted in `secrets.json` (key `secret.key`, in the data folder), never sends it
back to the dock (`••••`) and never writes it in the console. Share neither this folder nor the
cookie; the **Log in** button avoids copying it by hand ([`SOURCES.md`](SOURCES.md)).

**Two people change the dock at the same time: what happens?** The server applies the changes one
by one, in their order of arrival. Stations, slots and fields update live in every open dock; the
**Sources** page shows another person's changes after a reload. Two changes of different
settings are both kept (each field setting, typed value or lock only changes what it touches).
For the same setting, the last one saved wins, without warning. The **Edit** forms of a Source or
a slot only send what was changed in the form: a form left open does not put back the old values
of the other settings. Sharing the roles (one person on Sources and Stations, the others on Live)
avoids changing the same setting twice. Game profiles are read-only in the dock;
the dock language belongs to each browser.

**Forgotten dock password?** An administrator gives a new one on the **Users** page. If no
administrator can log in any more: stop the server, run `texte-distant --set-password <name>` in a
terminal (see [`INSTALL.md`](INSTALL.md#3-settings)), type the new password, then start the server
again. An unknown name creates a new administrator.

**Several OBS?** One station per OBS (or per scene showing its own matches), each with its token;
all of them can follow the same Source.

**Where is my data, how do I back it up?** In the data folder shown when the server starts
([`INSTALL.md`](INSTALL.md#3-settings)). Copy it with the server stopped; keep `secret.key` with
`secrets.json`, otherwise cookies and tokens must be entered again; `users.json` keeps the dock
accounts.

**Does the timer keep running when getpaird no longer answers?** Yes: the server computes it
every second. The other fields follow their **When missing** rule ([`FIELDS.md`](FIELDS.md)).

**The "Texte distant" source does not show in OBS.** Check the OBS version (31.1 or newer), that
the log holds `[texte-distant] plugin loaded`, and on Linux that OBS is not the Flatpak
([`PLUGIN.md`](PLUGIN.md#1-installation)).

**The "Texte distant" dock does not show in OBS.** Check that **Show the dock of the server in OBS**
is ticked in **Tools → Texte distant…** and look in the **Docks** menu. With the 0.9.0 plugin, the
dock can be missing when the OBS built-in browser starts after the plugin (the log holds
`OBS browser panel not available: no dock`): install the 0.9.1 plugin or newer, or meanwhile add
the dock by hand (**Docks → Custom Browser Docks…**, address `http://127.0.0.1:8787/dock/`).

**Change the port, update, go back?** See [`INSTALL.md`](INSTALL.md) (§3, §4).

**I come from the `getpaird_to_txt.ps1` script.** See [`MIGRATION.md`](MIGRATION.md).
