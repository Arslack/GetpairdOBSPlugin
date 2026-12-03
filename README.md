# Texte distant pour OBS

🇬🇧 [English version](README.en.md)

Affiche dans OBS les données d'un tournoi de cartes à collectionner (pairing **getpaird**, Magic: The Gathering
en V1) : noms des joueurs, scores, points de vie, timer de ronde, appariements, classement…

Le système se compose de :

1. un **serveur** Node.js qui interroge l'API getpaird et diffuse les valeurs en temps réel ;
2. un **dock web** pour choisir les tables suivies et corriger les valeurs à la main ;
3. un **plugin OBS** qui ajoute une source « Texte distant ».

> 🚧 Projet en cours de développement (jalons M0 à M3 : lecture de getpaird, Sources, postes et
> champs, pilotables par la commande `cli`). Le plan complet est dans [`PLAN.md`](PLAN.md).
> La documentation d'installation et d'utilisation arrivera au jalon M9 ; la documentation
> technique est dans [`docs/`](docs/README.md).

Langues : **français** et **anglais** (textes, libellés des champs et documentation). Voir
[`docs/SOURCES.md`](docs/SOURCES.md#langue).

## Développement

Prérequis : Node.js ≥ 22 et pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm check
```

Voir [`CONTRIBUTING.md`](CONTRIBUTING.md) (branches, commits, PR) et [`CLAUDE.md`](CLAUDE.md) pour les conventions.
