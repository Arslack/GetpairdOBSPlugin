# Postes, slots et champs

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
- Le **jeton** du poste (pour le plugin OBS) est enregistré chiffré avec les secrets ;
  `cli station token <poste>` l'affiche, `--new` le renouvelle.

## Liste des champs

Les champs sont nommés relativement au poste.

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

### Modèles de ligne

| Liste                | Modèle par défaut                                     | Repères disponibles                                                                                                                    |
| -------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| appariements         | `Table {table} : {p1}  {p1_score} - {p2_score}  {p2}` | `{table}`, `{status}`, `{draws}`, `{p1}`, `{p1_score}`, `{p1_username}`, `{p1_record}`, `{p1_archetype}`, `{p1_<compteur>}`, idem `p2` |
| appariement avec bye | `Table {table} : {p1} (BYE)`                          | idem                                                                                                                                   |
| classement           | `{rank}. {name}  {record}  ({match_points} pts)`      | `{rank}`, `{name}`, `{username}`, `{record}`, `{match_points}`                                                                         |

Un repère inconnu est laissé tel quel.

## Réglages d'un champ

| Mode       | Valeur affichée                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------- |
| `API`      | valeur du site ; si elle est absente ou si le site est en panne → règle de secours                        |
| `FORCED`   | toujours la valeur manuelle                                                                               |
| `REQUIRED` | valeur du site si non vide, sinon la valeur manuelle ; si les deux sont vides, le dock demande une saisie |
| `DEFAULT`  | toujours la valeur par défaut                                                                             |

| Règle de secours | Effet                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------- |
| `KEEP_LAST`      | garde la dernière valeur venue du site (origine `last_known`), sinon la valeur par défaut |
| `DEFAULT`        | valeur par défaut                                                                         |
| `EMPTY`          | vide                                                                                      |

- **Ordre** : slot verrouillé → `FORCED` / `DEFAULT` → valeur du site → règle de secours.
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
