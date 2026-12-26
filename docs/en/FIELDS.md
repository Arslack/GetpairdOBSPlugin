# Stations, slots and fields

🇫🇷 [Version française](../FIELDS.md)

## Stations and slots

A **station** is one broadcast (one OBS). It reads a Source and holds **slots**:
each slot follows a match, chosen by getpaird **featured slot** (1, 2 or 3) or by **table
number**. There is no tracking by player.

- A new station has a slot `A` on featured 1.
- **New round**: by default the slot keeps the same target (`keep`). With `--prompt`, the slot
  values stay frozen and the dock asks to choose the table; any setting of the slot ends the wait.
- **On air** (`slot lock`): the slot values are frozen as displayed.
- Target missing from the round (empty featured slot, unknown table): warning, and the slot
  fields follow their fallback rule.
- The station **token** (for the OBS plugin, menu **Tools → Texte distant…**, see
  [`PLUGIN.md`](PLUGIN.md)) is stored encrypted with the secrets; `cli station token <station>`
  shows it, `--new` renews it.

## Field list

Fields are named relative to the station. The ids (`slot.A.p1.name`…) are the same in every
language; only their labels are translated.

| Field                                                                              | Value                                                                                |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `tournament.name`, `.game`, `.format`, `.status`, `.twitch_channel`                | tournament info                                                                      |
| `round.number`, `.label`, `.status`                                                | current round                                                                        |
| `round.timer`                                                                      | `mm:ss`, recomputed every second (keeps running during an outage)                    |
| `list.pairings`, `list.standings`                                                  | multi-line lists (see the line templates)                                            |
| `raw:<path>`                                                                       | simple value of the raw JSON, e.g. `raw:round.timer_minutes`, `raw:pairings.0.table` |
| `slot.<S>.table`, `.score` (“2 - 1”), `.draws`, `.status`, `.bye` (“BYE” or empty) | followed match                                                                       |
| `slot.<S>.p1.name`, `.username`, `.score`, `.record`, `.archetype` (same for `p2`) | players                                                                              |
| `slot.<S>.p1.<counter>` (e.g. `life`, `poison`)                                    | counters of the game profile                                                         |

A `raw:` field must be added to the station (`cli field add <station> raw:<path>`) to be computed.

### Field labels

Labels shown in the catalogue (OBS plugin drop-down list, dock), in English and French:

| Field                                        | English                                        | Français                                      |
| -------------------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| `tournament.name`                            | Tournament · name                              | Tournoi · nom                                 |
| `tournament.game`                            | Tournament · game                              | Tournoi · jeu                                 |
| `tournament.format`                          | Tournament · format                            | Tournoi · format                              |
| `tournament.status`                          | Tournament · status                            | Tournoi · état                                |
| `tournament.twitch_channel`                  | Tournament · Twitch channel                    | Tournoi · chaîne Twitch                       |
| `round.number`                               | Round · number                                 | Ronde · numéro                                |
| `round.label`                                | Round · label                                  | Ronde · libellé                               |
| `round.status`                               | Round · status                                 | Ronde · état                                  |
| `round.timer`                                | Round · timer                                  | Ronde · timer                                 |
| `list.pairings`                              | Pairings list                                  | Liste des appariements                        |
| `list.standings`                             | Standings                                      | Classement                                    |
| `slot.A.table` / `.score` / `.draws`         | Slot A · table / score / draws                 | Slot A · table / score / nuls                 |
| `slot.A.status` / `.bye`                     | Slot A · match status / bye                    | Slot A · état du match / bye                  |
| `slot.A.p1.name` / `.username`               | Slot A · player 1 · name / username            | Slot A · joueur 1 · nom / nom d'utilisateur   |
| `slot.A.p1.score` / `.record` / `.archetype` | Slot A · player 1 · score / record / archetype | Slot A · joueur 1 · score / bilan / archétype |
| `slot.A.p1.life` / `.poison` (MTG profile)   | Slot A · player 1 · life / poison              | Slot A · joueur 1 · points de vie / poison    |
| `raw:<path>`                                 | JSON · `<path>`                                | JSON · `<chemin>`                             |

### Line templates

| List             | Default template (English)                           | Available placeholders                                                                                                                    |
| ---------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| pairings         | `Table {table}: {p1}  {p1_score} - {p2_score}  {p2}` | `{table}`, `{status}`, `{draws}`, `{p1}`, `{p1_score}`, `{p1_username}`, `{p1_record}`, `{p1_archetype}`, `{p1_<counter>}`, same for `p2` |
| pairing with bye | `Table {table}: {p1} (BYE)`                          | same                                                                                                                                      |
| standings        | `{rank}. {name}  {record}  ({match_points} pts)`     | `{rank}`, `{name}`, `{username}`, `{record}`, `{match_points}`                                                                            |

An unknown placeholder is left as is.

The default templates follow the server language (in French: `Table {table} : {p1}  {p1_score} - {p2_score}  {p2}`,
`Table {table} : {p1} (BYE)`). A template changed on a station is kept as is whatever the language.

## Field settings

| Mode       | Displayed value                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `API`      | the manual value when it is filled in, else the value from the site; if that one is missing or the site is down → fallback rule |
| `FORCED`   | always the manual value                                                                                                         |
| `REQUIRED` | value from the site if not empty, else the manual value; if both are empty, the dock asks for input                             |
| `DEFAULT`  | always the default value                                                                                                        |

| Fallback rule | Effect                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------ |
| `KEEP_LAST`   | keeps the last value that came from the site (origin `last_known`), else the default value |
| `DEFAULT`     | default value                                                                              |
| `EMPTY`       | empty                                                                                      |

- **Order**: `FORCED` or `API` with a manual value (even on a locked slot) → locked slot → `DEFAULT` → value from the site → fallback rule.
- **Inheritance** (the most precise wins): profile preset → station setting (`p1.name`, every
  slot) → slot setting (`slot.A.p1.name`).
- **Outage**: the site is considered down when the Source is `DOWN` (or has not answered since
  start-up). In `DEGRADED`, the last response received is still used.
- **Origin** of each value: `api`, `manual`, `default`, `last_known`, `locked`, `empty`, with
  the date at which it appeared.
- **Typed value** (`cli field set`): the field switches to `FORCED`; ↺ (`cli field reset`) goes back to
  the previous mode.
- **Answer to a prompt** (`cli field answer`): used as long as the slot follows the same match. When
  the slot moves to another match, the last values and the answers of the slot are forgotten.
- **Switch everything to manual** (`cli manual <station>`): every value shown from the site becomes
  `FORCED` (except the timer, which keeps counting, the lists and empty or default values).

The last displayed values are saved in `state.json` (at most every 5 s) so that `KEEP_LAST`
also works after a server restart during an outage.

## Trying it from the command line

```bash
pnpm --filter @texte-distant/server cli station add "Stream table" "Saturday tournament"
pnpm --filter @texte-distant/server cli slot set "Stream table" A table 12
pnpm --filter @texte-distant/server cli fields "Stream table"     # Ctrl+C to stop
```
