# Texte distant for OBS

🇫🇷 [Version française](README.md)

_Texte distant_ (“remote text”) shows the data of a trading card game tournament in OBS
(**getpaird** pairing, Magic: The Gathering in V1): player names, scores, life totals, round
timer, pairings, standings…

The system is made of:

1. a Node.js **server** that polls the getpaird API and broadcasts the values in real time;
2. a **web dock** to choose the followed tables and correct values by hand;
3. an **OBS plugin** that adds a “Texte distant” (remote text) source.

> 🚧 Work in progress (milestones M0 to M4: reading getpaird, Sources, stations and fields,
> server with REST API and WebSocket, `cli` command). The full plan is in [`PLAN.md`](PLAN.md) (French).
> Installation and user documentation will come with milestone M9; the technical documentation
> is in [`docs/en/`](docs/en/README.md).

Languages: **French** and **English** (texts, field labels and documentation). See
[`docs/en/SOURCES.md`](docs/en/SOURCES.md#language).

## Development

Requirements: Node.js ≥ 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm check
pnpm --filter @texte-distant/server dev   # server on http://127.0.0.1:8787
```

Server settings and protocol: [`docs/en/PROTOCOL.md`](docs/en/PROTOCOL.md).

See [`CONTRIBUTING.en.md`](CONTRIBUTING.en.md) (branches, commits, PRs) and [`CLAUDE.md`](CLAUDE.md) (French) for the conventions.
