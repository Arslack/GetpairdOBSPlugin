# Plugin OBS « Texte distant »

Plugin natif C++17 (Qt 6, libobs, OBS ≥ 31.1) pour Windows et Linux, basé sur le
[`obs-plugintemplate`](https://github.com/obsproject/obs-plugintemplate) officiel. Il ajoute une source
« Texte distant » dont le contenu vient du serveur.

- Mode d'emploi, compilation et vérification manuelle : [`docs/PLUGIN.md`](../docs/PLUGIN.md)
  ([English](../docs/en/PLUGIN.md)).
- Organisation du code et choix de la bibliothèque WebSocket :
  [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md#7-plugin-obs).

| Dossier                    | Contenu                                                                    |
| -------------------------- | -------------------------------------------------------------------------- |
| `src/core/`                | logique sans OBS (adresse, protocole, valeurs, versions)                   |
| `src/`                     | intégration OBS : connexion, source, réglages, dock, mises à jour          |
| `src/third-party/`         | en-tête du panneau navigateur d'obs-browser (non modifié)                  |
| `tests/`                   | tests du cœur, sans OBS                                                    |
| `data/locale/`             | textes en français (`fr-FR.ini`) et en anglais (`en-US.ini`)               |
| `cmake/`, `CMakePresets.json`, `buildspec.json` | build d'obs-plugintemplate (+ `cmake/texte-distant/`) |

Licence : GPL-2.0-or-later ([`LICENSE`](LICENSE)), comme OBS et le reste du projet.
