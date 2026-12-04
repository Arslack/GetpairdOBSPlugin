# Technical documentation

🇫🇷 [Version française](../README.md)

| Document                                   | Contents                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| [`INSTALL.md`](INSTALL.md)                 | Installing the server (Windows, Linux), `server.env` settings, updates               |
| [`USAGE.md`](USAGE.md)                     | User guide with screenshots: Sources, stations, slots, driving the show              |
| [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) | Indicators and messages, network and firewall, frequently asked questions            |
| [`MIGRATION.md`](MIGRATION.md)             | Moving from the `getpaird_to_txt.ps1` script to Texte distant                        |
| [`ARCHITECTURE.md`](ARCHITECTURE.md)       | Code overview: packages, modules, journey of a value, design choices                 |
| [`PROVIDERS.md`](PROVIDERS.md)             | Reading a pairing site (getpaird) and adding a new site                              |
| [`SOURCES.md`](SOURCES.md)                 | Data folder, Sources, polling, browser login, language, `cli` commands               |
| [`PROFILES.md`](PROFILES.md)               | Game profiles (`mtg`, `generic`) and adding a game                                   |
| [`FIELDS.md`](FIELDS.md)                   | Stations, slots, field list, line templates, modes and fallback rules                |
| [`PROTOCOL.md`](PROTOCOL.md)               | Starting the server, REST API and WebSocket protocol (dock, OBS plugin)              |
| [`DOCK.md`](DOCK.md)                       | Web dock: opening it in OBS, pages, password, development                            |
| [`PLUGIN.md`](PLUGIN.md)                   | OBS plugin: installation, connecting to the server, "Texte distant" source, building |

The [Wiki](https://github.com/Arslack/GetpairdOBSPlugin/wiki) copies `INSTALL.md`, `USAGE.md`, `PLUGIN.md`, `TROUBLESHOOTING.md` and
`MIGRATION.md` at each update of `main`
(workflow `.github/workflows/wiki.yml`): edit `docs/`, never the Wiki itself.

See also: [`PLAN.md`](../../PLAN.md) (project plan, in French), [`CLAUDE.md`](../../CLAUDE.md)
(conventions, in French), [`legacy/`](../../legacy/) (former PowerShell script).
