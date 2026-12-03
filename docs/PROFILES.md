# Profils de jeu

🇬🇧 [English version](en/PROFILES.md)

Un profil de jeu décrit ce qui est propre à un jeu : les compteurs de chaque joueur (points de vie,
poison…), leurs valeurs par défaut et des réglages préparés pour certains champs. Les profils sont
des fichiers JSON du dossier [`profiles/`](../profiles/), chargés au démarrage du serveur.

| Fichier        | Rôle                                                                     |
| -------------- | ------------------------------------------------------------------------ |
| `mtg.json`     | Magic: The Gathering : points de vie et poison                           |
| `generic.json` | Repli quand aucun profil ne correspond au jeu : champs communs seulement |

## Choix du profil

- **Automatique** (par défaut) : le serveur compare `tournament.game` (ex. « Magic: The Gathering »)
  aux valeurs de `match.game` de chaque profil, sans tenir compte des majuscules ni des espaces autour.
  Sans correspondance, le profil `generic` est utilisé.
- **Forcé** pour une Source : `cli profile <source> mtg` (et `cli profile <source> auto` pour revenir
  au choix automatique).
- Après un redémarrage pendant une panne, le serveur garde le profil utilisé en dernier.

## Format d'un profil

```jsonc
{
  "id": "mtg", // minuscules, chiffres et tirets
  "displayName": "Magic: The Gathering",
  "match": { "game": ["Magic: The Gathering", "Magic", "MTG"] },
  "playerCounters": [
    {
      "key": "life", // champ slot.<S>.p1.life / p2.life
      "label": { "fr": "points de vie", "en": "life" }, // libellé dans le catalogue des champs
      "type": "number",
      "source": "life", // nom du compteur renvoyé par le site
      "default": 20,
      "defaultByFormat": { "Commander": 40, "Duel Commander": 20 },
    },
  ],
  "fieldPresets": {
    "p1.name": {
      "mode": "API",
      "fallback": "KEEP_LAST",
      "defaultValue": { "fr": "Joueur 1", "en": "Player 1" },
    },
    "p1.archetype": { "mode": "REQUIRED", "fallback": "KEEP_LAST" },
  },
}
```

- **Textes traduits** : `displayName`, `label` et les valeurs `defaultValue` / `manualValue` des
  préréglages acceptent un texte unique (`"poison"`) ou un texte par langue
  (`{ "fr": "points de vie", "en": "life" }`). La langue du serveur est utilisée, sinon le
  français, sinon l'anglais. Voir [`SOURCES.md`](SOURCES.md#langue).
- **`defaultByFormat`** : le format du tournoi est comparé **exactement** (sans tenir compte des
  majuscules). « Duel Commander » ne correspond donc pas à « Commander ». Un format absent de la
  liste prend `default`.
- **`fieldPresets`** : réglages appliqués à tous les postes utilisant ce profil, par identifiant de
  champ sans slot (`p1.name` vaut pour `slot.A.p1.name`, `slot.B.p1.name`…) ou par champ global
  (`round.timer`). Voir [`FIELDS.md`](FIELDS.md) pour les modes et règles de secours.
- Un nom de compteur ne peut pas reprendre un champ joueur existant (`name`, `score`, `record`…).

Ajouter un jeu = ajouter un fichier, puis redémarrer le serveur. Un fichier invalide empêche le
démarrage avec un message qui indique le fichier et le champ en cause.
