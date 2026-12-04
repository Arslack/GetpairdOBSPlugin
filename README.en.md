# Texte distant for OBS

🇫🇷 [Version française](README.md)

_Texte distant_ (“remote text”) shows the data of a trading card game tournament in OBS
(**getpaird** pairing, Magic: The Gathering in V1): player names, scores, life totals, round
timer, pairings, standings…

The system is made of:

1. a Node.js **server** that polls the getpaird API and broadcasts the values in real time;
2. a **web dock** to choose the followed tables and correct values by hand;
3. an **OBS plugin** that adds a “Texte distant” (remote text) source.

> 🚧 Work in progress (milestones M0 to M5, M7 and M8: reading getpaird, Sources, stations and fields,
> server with REST API and WebSocket, web dock, `cli` command, OBS plugin, packages and Releases). The full
> plan is in [`PLAN.md`](PLAN.md) (French). The technical documentation is in [`docs/en/`](docs/en/README.md).

## 📦 Installation

The server and the OBS plugin are downloaded from the [Releases](https://github.com/Arslack/GetpairdOBSPlugin/releases):
Windows installer or `.deb` for the server, see [`docs/en/INSTALL.md`](docs/en/INSTALL.md); plugin, see
[`docs/en/PLUGIN.md`](docs/en/PLUGIN.md#1-installation).

## 📖 User guide

**[Read the user guide](docs/en/USAGE.md)** (also in the [Wiki](https://github.com/Arslack/GetpairdOBSPlugin/wiki)): start the server,
add a Source, create a station and its slots, then drive the live show from the dock.
The OBS plugin has its own guide: [`docs/en/PLUGIN.md`](docs/en/PLUGIN.md).

[![Live page of the dock](docs/images/en/direct-slot.png)](docs/en/USAGE.md)

Languages: **French** and **English** (texts, field labels and documentation). See
[`docs/en/SOURCES.md`](docs/en/SOURCES.md#language).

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
