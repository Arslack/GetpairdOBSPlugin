# Texte distant for OBS

🇫🇷 [Version française](README.md)

_Texte distant_ (“remote text”) shows the data of a trading card game tournament in OBS
(**getpaird** pairing, Magic: The Gathering in V1): player names, scores, life totals, round
timer, pairings, standings…

```mermaid
flowchart LR
  G[getpaird] -->|overlay| S[Texte distant server]
  S <-->|WebSocket| D[Web dock<br/>browser or OBS]
  S -->|WebSocket| O1[OBS + plugin<br/>PC 1]
  S -->|WebSocket| O2[OBS + plugin<br/>PC 2…]
```

1. The **server** polls getpaird and broadcasts the values in real time.
2. The **web dock** chooses the followed tables and corrects values by hand.
3. The **OBS plugin** adds a **Texte distant** (remote text) source that shows one field
   (“Slot A · player 1 · life”) with the usual formatting of an OBS text.

Languages: **French** and **English** (interface, field labels, documentation). The project plan
is in [`PLAN.md`](PLAN.md) (French), the documentation in [`docs/en/`](docs/en/README.md) (also in
the [Wiki](https://github.com/Arslack/GetpairdOBSPlugin/wiki)).

## 🚀 Quick start

1. **Install the server** on a PC of the network, often the OBS one: Windows installer, `.deb` package
   (Ubuntu, Debian) or portable version, in the
   [Releases](https://github.com/Arslack/GetpairdOBSPlugin/releases). → [`docs/en/INSTALL.md`](docs/en/INSTALL.md)
2. **Install the OBS plugin** (OBS 31.1 or newer) on each PC with OBS: Windows installer or Ubuntu 24.04
   `.deb`, from the **same** Release as the server. → [`docs/en/PLUGIN.md`](docs/en/PLUGIN.md#1-installation)
3. **Add a getpaird Source**: open the dock (**Texte distant (dock)** shortcut, or
   `http://127.0.0.1:8787/dock/`), **Sources** page, paste the **overlay URL** of the tournament
   (`https://getpaird.io/overlay/<code>/data`), then **Test the connection**. When the overlay asks for a
   login, **Log in** opens getpaird in a browser and keeps the session.
   → [`docs/en/USAGE.md`](docs/en/USAGE.md#3-add-a-source)

   > 🔒 The getpaird session cookie lets anyone act **on your behalf**: do not share it. The server keeps
   > it encrypted and never sends it back to the dock.

4. **Create a station and its slots** (**Stations** page): one station per OBS, one slot per followed
   match (featured match or table number). Copy the server address, the station id and the token into
   OBS, **Tools → Texte distant…**. → [`docs/en/USAGE.md`](docs/en/USAGE.md#4-create-a-station-and-its-slots),
   [`docs/en/PLUGIN.md`](docs/en/PLUGIN.md#2-connecting-to-the-server)
5. **Add texts in OBS**: **+ → Texte distant**, choose the **Field** in the list.
   → [`docs/en/PLUGIN.md`](docs/en/PLUGIN.md#3-adding-a-text); field list:
   [`docs/en/FIELDS.md`](docs/en/FIELDS.md#field-list)
6. **Drive the live show** from the dock: choice of tables, mode of each field (site, typed, default
   value), correcting a value, **On air** lock, questions of the server at each round.
   → [`docs/en/USAGE.md`](docs/en/USAGE.md#5-drive-the-live-show)

[![Live page of the dock](docs/images/en/direct-slot.png)](docs/en/USAGE.md)

## 🛟 Outages, network and questions

- **Indicators and messages** (server unreachable, Source down, getpaird login needed, plugin
  refused…) and **FAQ**: [`docs/en/TROUBLESHOOTING.md`](docs/en/TROUBLESHOOTING.md). During an outage, OBS
  keeps the last texts and the timer keeps running.
- **Network**: everything on one PC, nothing to open. With OBS or the dock on other PCs, open the port of
  the server (8787) **on the server PC only** and protect the dock with a password.
  → [`docs/en/TROUBLESHOOTING.md`](docs/en/TROUBLESHOOTING.md#2-network-and-firewall)
- **Updates**: the dock and the plugin tell about a new Release; install the server and the plugin over
  the old ones, or go back to an older Release. → [`docs/en/INSTALL.md`](docs/en/INSTALL.md#4-updates)
- **From the `getpaird_to_txt.ps1` script**: how its `.txt` files map to the fields.
  → [`docs/en/MIGRATION.md`](docs/en/MIGRATION.md)

## Development

Requirements: Node.js ≥ 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm check                                # also builds the dock
pnpm --filter @texte-distant/server dev   # server on http://127.0.0.1:8787, dock on /dock/
pnpm --filter @texte-distant/dock start   # dev dock on http://localhost:4200/dock/
```

Server settings and protocol: [`docs/en/PROTOCOL.md`](docs/en/PROTOCOL.md). Web dock:
[`docs/en/DOCK.md`](docs/en/DOCK.md).

OBS plugin (C++17, CMake; OBS, Qt and dependencies: see [`docs/en/PLUGIN.md`](docs/en/PLUGIN.md#7-building)):

```bash
cmake -S obs-plugin/tests -B build_tests && cmake --build build_tests && ctest --test-dir build_tests
cd obs-plugin && cmake --preset ubuntu-x86_64 && cmake --build --preset ubuntu-x86_64
```

See [`CONTRIBUTING.en.md`](CONTRIBUTING.en.md) (branches, commits, PRs) and [`CLAUDE.md`](CLAUDE.md) (French) for the conventions.

## License

Copyright (C) 2026 Texte distant contributors. Texte distant is free software: you can
redistribute it and modify it under the terms of the GNU General Public License, version 2 or
(at your option) any later version ([`LICENSE`](LICENSE)). It comes with **no warranty**.
