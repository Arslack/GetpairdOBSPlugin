# Documentation technique

🇬🇧 [English version](en/README.md)

| Document                                   | Contenu                                                                                |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| [`INSTALL.md`](INSTALL.md)                 | Installation du serveur (Windows, Linux), réglages `server.env`, mises à jour          |
| [`USAGE.md`](USAGE.md)                     | Guide d'utilisation avec captures : Sources, postes, slots, pilotage du direct         |
| [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) | Indicateurs et messages, réseau et pare-feu, questions fréquentes                      |
| [`MIGRATION.md`](MIGRATION.md)             | Passer du script `getpaird_to_txt.ps1` à Texte distant                                 |
| [`ARCHITECTURE.md`](ARCHITECTURE.md)       | Vue d'ensemble du code : paquets, modules, parcours d'une valeur, choix de conception  |
| [`PROVIDERS.md`](PROVIDERS.md)             | Lecture d'un site de pairing (getpaird) et ajout d'un nouveau site                     |
| [`SOURCES.md`](SOURCES.md)                 | Dossier de données, Sources, interrogation, connexion navigateur, commandes `cli`      |
| [`PROFILES.md`](PROFILES.md)               | Profils de jeu (`mtg`, `generic`) et ajout d'un jeu                                    |
| [`FIELDS.md`](FIELDS.md)                   | Postes, slots, liste des champs, modèles de ligne, modes et règles de secours          |
| [`PROTOCOL.md`](PROTOCOL.md)               | Démarrage du serveur, API REST et protocole WebSocket (dock, plugin OBS)               |
| [`DOCK.md`](DOCK.md)                       | Dock web : ouverture dans OBS, pages, mot de passe, développement                      |
| [`PLUGIN.md`](PLUGIN.md)                   | Plugin OBS : installation, connexion au serveur, source « Texte distant », compilation |

Le [Wiki](https://github.com/Arslack/GetpairdOBSPlugin/wiki) reprend `INSTALL.md`, `USAGE.md`, `PLUGIN.md`, `TROUBLESHOOTING.md` et
`MIGRATION.md` à chaque mise à jour de
`main` (workflow `.github/workflows/wiki.yml`) : modifier `docs/`, jamais le Wiki directement.

Voir aussi : [`PLAN.md`](../PLAN.md) (plan du projet), [`CLAUDE.md`](../CLAUDE.md) (conventions),
[`legacy/`](../legacy/) (ancien script PowerShell).
