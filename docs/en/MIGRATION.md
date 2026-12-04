# Migrating from `getpaird_to_txt.ps1`

🇫🇷 [Version française](../MIGRATION.md)

The [`getpaird_to_txt.ps1`](../../legacy/) PowerShell script wrote each value in a `.txt` file read
by an OBS text source ("Read from file"). Texte distant replaces it: the server reads getpaird, the
dock chooses and corrects the values, and the **Texte distant** OBS source gets the text directly,
without a file.

## 1. Install

1. The server ([`INSTALL.md`](INSTALL.md)) on the PC that ran the script.
2. The OBS plugin ([`PLUGIN.md`](PLUGIN.md#1-installation)) on each PC with OBS.

## 2. Carry over the `.ini`

In the dock, **Sources** page, **New Source**:

| `.ini` setting                           | In Texte distant                                                                                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Url`                                    | **Overlay URL** (same `https://getpaird.io/overlay/<code>/data` address)                                                                           |
| `Cookie`                                 | **Session cookie**; simpler: save the Source, then **Log in**, which opens getpaird in a browser and gets the session ([`SOURCES.md`](SOURCES.md)) |
| `IntervalSec`                            | **Interval during a round** and **outside rounds** (in milliseconds)                                                                               |
| `Slot`                                   | the station slot that follows this **Featured match** (step 3)                                                                                     |
| `JsonFile`                               | **Replay of a saved JSON file** mode                                                                                                               |
| `OutputDir`, `SaveRawJson`, `CleanStale` | no more files: not needed                                                                                                                          |

## 3. Create the station

**Stations** page: one station per OBS, on this Source ([`USAGE.md`](USAGE.md#4-create-a-station-and-its-slots)).
To find the files of the script again, create the slots this way:

- slot **A** (created with the station on featured match 1): **edit** it to follow
  **Featured match** number `Slot` of the `.ini` (2 by default); it replaces `player1_*` and
  `player2_*`;
- slots **B**, **C**…: one per `slotN_*` used (**Featured match** N).

A slot can also follow a **table number**, which the script could not do.

## 4. Replace the OBS sources

In OBS, set **Tools → Texte distant…** with the address, the id and the token of the station.
Then, for each text source that read a file: add a **Texte distant** source in the same scene,
choose the **Field** of the table below, set the same font, colour and position, and delete the
old source once the new one is checked.

| File of the script                                                         | Field of the Texte distant source                                                              |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `player1_name.txt`, `player2_name.txt`                                     | `slot.A.p1.name`, `slot.A.p2.name` (Slot A · player 1 · name)                                  |
| `player1_life.txt`, `player2_life.txt`                                     | `slot.A.p1.life`, `slot.A.p2.life`                                                             |
| `slotN_p1.txt`, `slotN_p2.txt`                                             | `slot.<S>.p1.name`, `slot.<S>.p2.name` (S: slot of step 3)                                     |
| `slotN_p1_username`, `_score`, `_record`, `_archetype`, `_life` (and `p2`) | `slot.<S>.p1.username`, `.score`, `.record`, `.archetype`, `.life`                             |
| `slotN_score`, `slotN_draws`, `slotN_status`, `slotN_bye`, `slotN_table`   | `slot.<S>.score`, `.draws`, `.status`, `.bye`, `.table`                                        |
| `tournament_name`, `_game`, `_format`, `_status`, `_twitch_channel`        | `tournament.name`, `.game`, `.format`, `.status`, `.twitch_channel`                            |
| `round_number`, `round_label`, `round_status`                              | `round.number`, `.label`, `.status`                                                            |
| `round_timer.txt`                                                          | `round.timer` (computed every second, no longer at each request)                               |
| `pairings.txt`, `standings.txt`                                            | `list.pairings`, `list.standings` (line shape: **Line templates of the lists** of the station) |
| other "flat" files (`mode.txt`…)                                           | `raw:<path>` (e.g. `raw:mode`), to add to the station ([`FIELDS.md`](FIELDS.md))               |

What the dock adds: correcting a value by hand, a fallback value when getpaird does not answer,
the **On air** lock ([`USAGE.md`](USAGE.md#5-drive-the-live-show)).

## 5. Stop the script

Once the scenes are checked: stop the script and **delete its `.ini`**, which holds the getpaird
cookie in clear text. The `output/` folder can be deleted.
