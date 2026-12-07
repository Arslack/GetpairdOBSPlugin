# Texte distant pour OBS

🇬🇧 [English version](README.en.md)

Affiche dans OBS les données d'un tournoi de cartes à collectionner (pairing **getpaird**, Magic: The Gathering
en V1) : noms des joueurs, scores, points de vie, timer de ronde, appariements, classement…

```mermaid
flowchart LR
  G[getpaird] -->|overlay| S[Serveur Texte distant]
  S <-->|WebSocket| D[Dock web<br/>navigateur ou OBS]
  S -->|WebSocket| O1[OBS + plugin<br/>PC 1]
  S -->|WebSocket| O2[OBS + plugin<br/>PC 2…]
```

1. Le **serveur** interroge getpaird et diffuse les valeurs en temps réel.
2. Le **dock web** choisit les tables suivies et corrige les valeurs à la main.
3. Le **plugin OBS** ajoute une source **Texte distant** qui affiche un champ (« Slot A · joueur 1 ·
   points de vie ») avec la mise en forme habituelle d'un texte OBS.

Langues : **français** et **anglais** (interface, libellés des champs, documentation). Le plan du projet
est dans [`PLAN.md`](PLAN.md), la documentation dans [`docs/`](docs/README.md) (aussi dans le
[Wiki](https://github.com/Arslack/GetpairdOBSPlugin/wiki)).

## 🚀 Démarrage rapide

1. **Installer le serveur** sur un PC du réseau, souvent celui d'OBS : installateur Windows, paquet `.deb`
   (Ubuntu, Debian) ou version portable, dans les
   [Releases](https://github.com/Arslack/GetpairdOBSPlugin/releases). → [`docs/INSTALL.md`](docs/INSTALL.md)
2. **Installer le plugin OBS** (OBS 31.1 ou plus récent) sur chaque PC qui a OBS : installateur Windows ou
   `.deb` Ubuntu 24.04, de la **même** Release que le serveur. → [`docs/PLUGIN.md`](docs/PLUGIN.md#1-installation)
3. **Ajouter une Source getpaird** : ouvrir le dock (raccourci **Texte distant (dock)**, ou
   `http://127.0.0.1:8787/dock/`), page **Sources**, coller l'**URL de l'overlay** du tournoi
   (`https://getpaird.io/overlay/<code>/data`), puis **Tester la connexion**. Si l'overlay demande une
   connexion, **Se connecter** ouvre getpaird dans un navigateur et garde la session.
   → [`docs/USAGE.md`](docs/USAGE.md#3-ajouter-une-source)

   > 🔒 Le cookie de session getpaird permet d'agir **en votre nom** : ne le partagez pas. Le serveur le
   > garde chiffré et ne le renvoie jamais au dock.

4. **Créer un poste et ses slots** (page **Postes**) : un poste par OBS, un slot par match suivi (match
   mis en avant ou numéro de table). Copier l'adresse du serveur, l'identifiant du poste et le jeton dans
   OBS, **Outils → Texte distant…**. → [`docs/USAGE.md`](docs/USAGE.md#4-créer-un-poste-et-ses-slots),
   [`docs/PLUGIN.md`](docs/PLUGIN.md#2-connexion-au-serveur)
5. **Ajouter des textes dans OBS** : **+ → Texte distant**, choisir le **Champ** dans la liste.
   → [`docs/PLUGIN.md`](docs/PLUGIN.md#3-ajouter-un-texte) ; liste des champs :
   [`docs/FIELDS.md`](docs/FIELDS.md#liste-des-champs)
6. **Piloter le direct** depuis le dock : choix des tables, mode de chaque champ (site, saisie, valeur
   par défaut), correction d'une valeur, verrou **À l'antenne**, questions du serveur à chaque ronde.
   → [`docs/USAGE.md`](docs/USAGE.md#5-piloter-le-direct)

[![Page Direct du dock](docs/images/fr/direct-slot.png)](docs/USAGE.md)

## 🛟 Pannes, réseau et questions

- **Indicateurs et messages** (serveur injoignable, Source en panne, reconnexion à getpaird, plugin
  refusé…) et **FAQ** : [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md). Pendant une panne, OBS garde
  les derniers textes et le timer continue.
- **Réseau** : tout sur un PC, rien à ouvrir. Avec OBS ou le dock sur d'autres PC, ouvrir le port du
  serveur (8787) **sur le PC du serveur seulement** et protéger le dock par un mot de passe.
  → [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md#2-réseau-et-pare-feu)
- **Mises à jour** : le dock et le plugin signalent une nouvelle Release ; installer serveur et plugin
  par-dessus, ou revenir à une Release plus ancienne. → [`docs/INSTALL.md`](docs/INSTALL.md#4-mises-à-jour)
- **Depuis le script `getpaird_to_txt.ps1`** : correspondance entre ses fichiers `.txt` et les champs.
  → [`docs/MIGRATION.md`](docs/MIGRATION.md)

## Développement

Prérequis : Node.js ≥ 22 et pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm check                                # construit aussi le dock
pnpm --filter @texte-distant/server dev   # serveur sur http://127.0.0.1:8787, dock sur /dock/
pnpm --filter @texte-distant/dock start   # dock en mode dev sur http://localhost:4200/dock/
```

Réglages du serveur et protocole : [`docs/PROTOCOL.md`](docs/PROTOCOL.md). Dock web :
[`docs/DOCK.md`](docs/DOCK.md).

Plugin OBS (C++17, CMake ; OBS, Qt et dépendances : voir [`docs/PLUGIN.md`](docs/PLUGIN.md#7-compiler)) :

```bash
cmake -S obs-plugin/tests -B build_tests && cmake --build build_tests && ctest --test-dir build_tests
cd obs-plugin && cmake --preset ubuntu-x86_64 && cmake --build --preset ubuntu-x86_64
```

Voir [`CONTRIBUTING.md`](CONTRIBUTING.md) (branches, commits, PR) et [`CLAUDE.md`](CLAUDE.md) pour les conventions.

## Licence

Copyright (C) 2026 Texte distant contributors. Texte distant est un logiciel libre : vous pouvez le
redistribuer et le modifier selon les termes de la licence publique générale GNU, version 2 ou
(à votre choix) toute version ultérieure ([`LICENSE`](LICENSE)). Il est fourni **sans aucune
garantie**.
