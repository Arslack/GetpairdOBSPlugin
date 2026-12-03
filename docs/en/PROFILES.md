# Game profiles

🇫🇷 [Version française](../PROFILES.md)

A game profile describes what is specific to a game: the counters of each player (life,
poison…), their default values and prepared settings for some fields. Profiles are JSON files
in the [`profiles/`](../../profiles/) folder, loaded when the server starts.

| File           | Role                                                          |
| -------------- | ------------------------------------------------------------- |
| `mtg.json`     | Magic: The Gathering: life and poison                         |
| `generic.json` | Fallback when no profile matches the game: common fields only |

## Choosing the profile

- **Automatic** (default): the server compares `tournament.game` (e.g. “Magic: The Gathering”)
  with the `match.game` values of each profile, ignoring case and surrounding spaces.
  Without a match, the `generic` profile is used.
- **Forced** for a Source: `cli profile <source> mtg` (and `cli profile <source> auto` to go back
  to the automatic choice).
- After a restart during an outage, the server keeps the profile used last.

## Profile format

```jsonc
{
  "id": "mtg", // lowercase letters, digits and hyphens
  "displayName": "Magic: The Gathering",
  "match": { "game": ["Magic: The Gathering", "Magic", "MTG"] },
  "playerCounters": [
    {
      "key": "life", // field slot.<S>.p1.life / p2.life
      "label": { "fr": "points de vie", "en": "life" }, // label in the field catalogue
      "type": "number",
      "source": "life", // counter name returned by the site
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

- **Translated texts**: `displayName`, `label` and the `defaultValue` / `manualValue` of the
  presets accept a single text (`"poison"`) or one text per language
  (`{ "fr": "points de vie", "en": "life" }`). The server language is used, else French,
  else English. See [`SOURCES.md`](SOURCES.md#language).
- **`defaultByFormat`**: the tournament format is compared **exactly** (ignoring case).
  “Duel Commander” therefore does not match “Commander”. A format missing from the list
  takes `default`.
- **`fieldPresets`**: settings applied to every station using this profile, by field id
  without slot (`p1.name` applies to `slot.A.p1.name`, `slot.B.p1.name`…) or by global field
  (`round.timer`). See [`FIELDS.md`](FIELDS.md) for the modes and fallback rules.
- A counter name cannot reuse an existing player field (`name`, `score`, `record`…).

Adding a game = adding a file, then restarting the server. An invalid file prevents the
start with a message naming the file and the faulty field.
