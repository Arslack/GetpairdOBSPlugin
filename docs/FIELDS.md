# Postes, slots et champs

🇬🇧 [English version](en/FIELDS.md)

## Postes et slots

Un **poste** correspond à une diffusion (un OBS). Il lit une Source et contient des **slots** :
chaque slot suit un match, choisi par **featured slot** getpaird (1, 2 ou 3) ou par **numéro de
table**. Il n'y a pas de suivi par joueur.

- Un nouveau poste a un slot `A` sur le featured 1.
- **Nouvelle ronde** : par défaut le slot garde la même cible (`keep`). Avec `--prompt`, les valeurs
  du slot restent figées et le dock demande de choisir la table ; tout réglage du slot lève l'attente.
- **À l'antenne** (`slot lock`) : les valeurs du slot sont figées telles qu'affichées.
- Cible absente de la ronde (featured vide, table inconnue) : avertissement, et les champs du slot
  suivent leur règle de secours.
- Le **jeton** du poste (pour le plugin OBS, menu **Outils → Texte distant…**, voir
  [`PLUGIN.md`](PLUGIN.md)) est enregistré chiffré avec les secrets ; `cli station token <poste>`
  l'affiche, `--new` le renouvelle.

## Liste des champs

Les champs sont nommés relativement au poste. Les identifiants (`slot.A.p1.name`…) sont les mêmes
dans toutes les langues ; seuls leurs libellés sont traduits.

| Champ                                                                                 | Valeur                                                                            |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `tournament.name`, `.game`, `.format`, `.status`, `.twitch_channel`                   | infos du tournoi                                                                  |
| `round.number`, `.label`, `.status`                                                   | ronde en cours                                                                    |
| `round.timer`                                                                         | `mm:ss`, recalculé chaque seconde (continue pendant une panne)                    |
| `list.pairings`, `list.standings`                                                     | listes multi-lignes (voir les modèles de ligne)                                   |
| `raw:<chemin>`                                                                        | valeur simple du JSON brut, ex. `raw:round.timer_minutes`, `raw:pairings.0.table` |
| `slot.<S>.table`, `.score` (« 2 - 1 »), `.draws`, `.status`, `.bye` (« BYE » ou vide) | match suivi                                                                       |
| `slot.<S>.p1.name`, `.username`, `.score`, `.record`, `.archetype` (idem `p2`)        | joueurs                                                                           |
| `slot.<S>.p1.<compteur>` (ex. `life`, `poison`)                                       | compteurs du profil de jeu                                                        |

Un champ `raw:` doit être ajouté au poste (`cli field add <poste> raw:<chemin>`) pour être calculé.

### Libellés des champs

Libellés affichés dans le catalogue (liste déroulante du plugin OBS, dock), en français et en anglais :

| Champ                                        | Français                                      | English                                        |
| -------------------------------------------- | --------------------------------------------- | ---------------------------------------------- |
| `tournament.name`                            | Tournoi · nom                                 | Tournament · name                              |
| `tournament.game`                            | Tournoi · jeu                                 | Tournament · game                              |
| `tournament.format`                          | Tournoi · format                              | Tournament · format                            |
| `tournament.status`                          | Tournoi · état                                | Tournament · status                            |
| `tournament.twitch_channel`                  | Tournoi · chaîne Twitch                       | Tournament · Twitch channel                    |
| `round.number`                               | Ronde · numéro                                | Round · number                                 |
| `round.label`                                | Ronde · libellé                               | Round · label                                  |
| `round.status`                               | Ronde · état                                  | Round · status                                 |
| `round.timer`                                | Ronde · timer                                 | Round · timer                                  |
| `list.pairings`                              | Liste des appariements                        | Pairings list                                  |
| `list.standings`                             | Classement                                    | Standings                                      |
| `slot.A.table` / `.score` / `.draws`         | Slot A · table / score / nuls                 | Slot A · table / score / draws                 |
| `slot.A.status` / `.bye`                     | Slot A · état du match / bye                  | Slot A · match status / bye                    |
| `slot.A.p1.name` / `.username`               | Slot A · joueur 1 · nom / nom d'utilisateur   | Slot A · player 1 · name / username            |
| `slot.A.p1.score` / `.record` / `.archetype` | Slot A · joueur 1 · score / bilan / archétype | Slot A · player 1 · score / record / archetype |
| `slot.A.p1.life` / `.poison` (profil MTG)    | Slot A · joueur 1 · points de vie / poison    | Slot A · player 1 · life / poison              |
| `raw:<chemin>`                               | JSON · `<chemin>`                             | JSON · `<path>`                                |

### Modèles de ligne

| Liste                | Modèle par défaut                                     | Repères disponibles                                                                                                                    |
| -------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| appariements         | `Table {table} : {p1}  {p1_score} - {p2_score}  {p2}` | `{table}`, `{status}`, `{draws}`, `{p1}`, `{p1_score}`, `{p1_username}`, `{p1_record}`, `{p1_archetype}`, `{p1_<compteur>}`, idem `p2` |
| appariement avec bye | `Table {table} : {p1} (BYE)`                          | idem                                                                                                                                   |
| classement           | `{rank}. {name}  {record}  ({match_points} pts)`      | `{rank}`, `{name}`, `{username}`, `{record}`, `{match_points}`                                                                         |

Un repère inconnu est laissé tel quel.

Les modèles par défaut suivent la langue du serveur (en anglais : `Table {table}: {p1}  {p1_score} - {p2_score}  {p2}`,
`Table {table}: {p1} (BYE)`, `{rank}. {name}  {record}  ({match_points} pts)`). Un modèle modifié sur un
poste est gardé tel quel quelle que soit la langue.

## Réglages d'un champ

| Mode       | Valeur affichée                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `API`      | valeur manuelle si elle est remplie, sinon valeur du site ; si celle-ci est absente ou si le site est en panne → règle de secours |
| `FORCED`   | toujours la valeur manuelle                                                                                                       |
| `REQUIRED` | valeur du site si non vide, sinon la valeur manuelle ; si les deux sont vides, le dock demande une saisie                         |
| `DEFAULT`  | toujours la valeur par défaut                                                                                                     |

| Règle de secours | Effet                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------- |
| `KEEP_LAST`      | garde la dernière valeur venue du site (origine `last_known`), sinon la valeur par défaut |
| `DEFAULT`        | valeur par défaut                                                                         |
| `EMPTY`          | vide                                                                                      |

- **Ordre** : `FORCED` ou `API` avec une valeur manuelle (même sur un slot verrouillé) → slot verrouillé → `DEFAULT` → valeur du site → règle de secours.
- **Héritage** (le plus précis gagne) : préréglage du profil → réglage du poste (`p1.name`, tous
  les slots) → réglage du slot (`slot.A.p1.name`).
- **Panne** : le site est considéré en panne quand la Source est `DOWN` (ou sans réponse depuis le
  démarrage). En `DEGRADED`, la dernière réponse reçue est encore utilisée.
- **Origine** de chaque valeur : `api`, `manual`, `default`, `last_known`, `locked`, `empty`, avec
  la date à laquelle elle est apparue.
- **Valeur saisie** (`cli field set`) : le champ passe en `FORCED` ; ↺ (`cli field reset`) revient au
  mode d'avant.
- **Réponse à une demande** (`cli field answer`) : utilisée tant que le slot suit le même match. Quand
  le slot passe à un autre match, les dernières valeurs et les réponses du slot sont oubliées.
- **Tout passer en manuel** (`cli manual <poste>`) : chaque valeur venue du site devient `FORCED`
  (sauf le chronomètre, qui continue de tourner, les listes et les valeurs vides ou par défaut).

Les dernières valeurs affichées sont enregistrées dans `state.json` (au plus toutes les 5 s) pour que
`KEEP_LAST` fonctionne aussi après un redémarrage du serveur pendant une panne.

## Essai en ligne de commande

```bash
pnpm --filter @texte-distant/server cli station add "Table stream" "Tournoi samedi"
pnpm --filter @texte-distant/server cli slot set "Table stream" A table 12
pnpm --filter @texte-distant/server cli fields "Table stream"     # Ctrl+C pour arrêter
```
