# Migrer depuis `getpaird_to_txt.ps1`

🇬🇧 [English version](en/MIGRATION.md)

Le script PowerShell [`getpaird_to_txt.ps1`](../legacy/) écrivait chaque valeur dans un fichier
`.txt` lu par une source texte d'OBS (« Lire depuis un fichier »). Texte distant le remplace : le
serveur lit getpaird, le dock choisit et corrige les valeurs, et la source OBS **Texte distant**
reçoit le texte directement, sans fichier.

## 1. Installer

1. Le serveur ([`INSTALL.md`](INSTALL.md)) sur le PC qui faisait tourner le script.
2. Le plugin OBS ([`PLUGIN.md`](PLUGIN.md#1-installation)) sur chaque PC qui a OBS.

## 2. Reprendre le `.ini`

Dans le dock, page **Sources**, **Nouvelle Source** :

| Réglage du `.ini`                        | Dans Texte distant                                                                                                                                                           |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Url`                                    | **URL de l'overlay** (même adresse `https://getpaird.io/overlay/<code>/data`)                                                                                                |
| `Cookie`                                 | **Cookie de session** ; plus simple : enregistrer la Source puis **Se connecter**, qui ouvre getpaird dans un navigateur et récupère la session ([`SOURCES.md`](SOURCES.md)) |
| `IntervalSec`                            | **Intervalle pendant une ronde** et **hors ronde** (en millisecondes)                                                                                                        |
| `Slot`                                   | le slot du poste qui suit ce **Match mis en avant** (étape 3)                                                                                                                |
| `JsonFile`                               | mode **Rejeu d’un fichier JSON enregistré**                                                                                                                                  |
| `OutputDir`, `SaveRawJson`, `CleanStale` | plus de fichiers : sans objet                                                                                                                                                |

## 3. Créer le poste

Page **Postes** : un poste par OBS, sur cette Source ([`USAGE.md`](USAGE.md#4-créer-un-poste-et-ses-slots)).
Pour retrouver les fichiers du script, créer les slots ainsi :

- slot **A** (créé avec le poste sur le match mis en avant n° 1) : le **modifier** pour suivre le
  **Match mis en avant** n° `Slot` du `.ini` (2 par défaut) ; il remplace `player1_*` et
  `player2_*` ;
- slots **B**, **C**… : un par `slotN_*` utilisé (**Match mis en avant** N).

Un slot peut aussi suivre un **numéro de table**, ce que le script ne savait pas faire.

## 4. Remplacer les sources d'OBS

Dans OBS, configurer **Outils → Texte distant…** avec l'adresse, l'identifiant et le jeton du
poste. Puis, pour chaque source texte qui lisait un fichier : ajouter une source **Texte
distant** dans la même scène, choisir le **Champ** du tableau ci-dessous, reprendre la police, la
couleur et la position, et supprimer l'ancienne source une fois la nouvelle vérifiée.

| Fichier du script                                                         | Champ de la source Texte distant                                                                |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `player1_name.txt`, `player2_name.txt`                                    | `slot.A.p1.name`, `slot.A.p2.name` (Slot A · joueur 1 · nom)                                    |
| `player1_life.txt`, `player2_life.txt`                                    | `slot.A.p1.life`, `slot.A.p2.life`                                                              |
| `slotN_p1.txt`, `slotN_p2.txt`                                            | `slot.<S>.p1.name`, `slot.<S>.p2.name` (S : slot de l'étape 3)                                  |
| `slotN_p1_username`, `_score`, `_record`, `_archetype`, `_life` (et `p2`) | `slot.<S>.p1.username`, `.score`, `.record`, `.archetype`, `.life`                              |
| `slotN_score`, `slotN_draws`, `slotN_status`, `slotN_bye`, `slotN_table`  | `slot.<S>.score`, `.draws`, `.status`, `.bye`, `.table`                                         |
| `tournament_name`, `_game`, `_format`, `_status`, `_twitch_channel`       | `tournament.name`, `.game`, `.format`, `.status`, `.twitch_channel`                             |
| `round_number`, `round_label`, `round_status`                             | `round.number`, `.label`, `.status`                                                             |
| `round_timer.txt`                                                         | `round.timer` (recalculé chaque seconde, plus seulement à chaque requête)                       |
| `pairings.txt`, `standings.txt`                                           | `list.pairings`, `list.standings` (forme des lignes : **Modèles de ligne des listes** du poste) |
| autres fichiers « à plat » (`mode.txt`…)                                  | `raw:<chemin>` (ex. `raw:mode`), à ajouter au poste ([`FIELDS.md`](FIELDS.md))                  |

Ce que le dock ajoute : correction d'une valeur à la main, valeur de secours quand getpaird ne
répond pas, verrou **À l'antenne** ([`USAGE.md`](USAGE.md#5-piloter-le-direct)).

## 5. Arrêter le script

Une fois les scènes vérifiées : arrêter le script et **supprimer son `.ini`**, qui contient le
cookie getpaird en clair. Le dossier `output/` peut être supprimé.
