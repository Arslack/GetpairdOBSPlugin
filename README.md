# Texte distant pour OBS

Affiche dans OBS les données d'un tournoi de cartes à collectionner (pairing **getpaird**, Magic: The Gathering
en V1) : noms des joueurs, scores, points de vie, timer de ronde, appariements, classement…

Le système se compose de :

1. un **serveur** Node.js qui interroge l'API getpaird et diffuse les valeurs en temps réel ;
2. un **dock web** pour choisir les tables suivies et corriger les valeurs à la main ;
3. un **plugin OBS** qui ajoute une source « Texte distant ».

> 🚧 Projet en cours de développement (jalon M0 : structure du dépôt). Le plan complet est dans
> [`PLAN.md`](PLAN.md). La documentation d'installation et d'utilisation arrivera au jalon M9.

## Développement

Prérequis : Node.js ≥ 22 et pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm check
```

Voir [`CLAUDE.md`](CLAUDE.md) pour les conventions.
