# Texte distant pour OBS

🇬🇧 [English version](README.en.md)

Affiche dans OBS les données d'un tournoi de cartes à collectionner (pairing **getpaird**, Magic: The Gathering
en V1) : noms des joueurs, scores, points de vie, timer de ronde, appariements, classement…

Le système se compose de :

1. un **serveur** Node.js qui interroge l'API getpaird et diffuse les valeurs en temps réel ;
2. un **dock web** pour choisir les tables suivies et corriger les valeurs à la main ;
3. un **plugin OBS** qui ajoute une source « Texte distant ».

> 🚧 Projet en cours de développement (jalons M0 à M5, M7 et M8 : lecture de getpaird, Sources, postes et
> champs, serveur avec API REST et WebSocket, dock web, commande `cli`, plugin OBS, paquets et Releases). Le plan
> complet est dans [`PLAN.md`](PLAN.md). La documentation technique est dans [`docs/`](docs/README.md).

## 📦 Installation

Serveur et plugin OBS se téléchargent dans les [Releases](https://github.com/Arslack/GetpairdOBSPlugin/releases) :
installateur Windows ou `.deb` pour le serveur, voir [`docs/INSTALL.md`](docs/INSTALL.md) ; plugin, voir
[`docs/PLUGIN.md`](docs/PLUGIN.md#1-installation).

## 📖 Guide d'utilisation

**[Lire le guide d'utilisation](docs/USAGE.md)** (aussi dans le [Wiki](https://github.com/Arslack/GetpairdOBSPlugin/wiki)) : lancer le
serveur, ajouter une Source, créer un poste et ses slots, puis piloter le direct depuis le dock.
Le plugin OBS a son propre guide : [`docs/PLUGIN.md`](docs/PLUGIN.md).

[![Page Direct du dock](docs/images/fr/direct-slot.png)](docs/USAGE.md)

Langues : **français** et **anglais** (textes, libellés des champs et documentation). Voir
[`docs/SOURCES.md`](docs/SOURCES.md#langue).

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
