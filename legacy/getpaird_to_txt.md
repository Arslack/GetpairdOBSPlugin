# getpaird_to_txt (script historique)

> Document d'origine du script, conservé comme référence. Texte distant (serveur et plugin OBS) le
> remplace : voir [`docs/MIGRATION.md`](../docs/MIGRATION.md) pour la correspondance entre ses
> fichiers et les champs.

Script PowerShell qui interroge en continu l'overlay **getpaird** d'un tournoi et écrit chaque information dans un fichier `.txt`, à utiliser comme source texte dans **OBS** (Texte GDI+ → « Lire depuis un fichier »).

Un fichier n'est réécrit que si sa valeur change.

## Démarrage rapide

1. Ouvrir `getpaird_to_txt.ini` (créé au premier lancement) et renseigner l'`Url` de l'overlay du tournoi et le `Slot` à afficher.
2. Lancer le script depuis le dossier du projet :

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\getpaird_to_txt.ps1
   ```

3. Dans OBS, pointer les sources texte vers les fichiers du dossier `output/`.
4. Pour arrêter : `Ctrl+C` dans la fenêtre du script.

> `-ExecutionPolicy Bypass` contourne le blocage des scripts de Windows pour ce lancement seulement. Pour pouvoir lancer `.\getpaird_to_txt.ps1` directement, exécuter une fois :
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

**Une seule instance à la fois** : deux copies du script qui écrivent dans le même dossier s'écrasent mutuellement.

## Configuration (`getpaird_to_txt.ini`)

Le fichier est créé automatiquement avec les valeurs par défaut s'il n'existe pas.

| Réglage       | Défaut   | Description |
|---------------|----------|-------------|
| `Url`         | —        | Adresse « data » de l'overlay getpaird (`https://getpaird.io/overlay/<code>/data`) |
| `Slot`        | `2`      | Match mis en avant utilisé pour `player1_*` / `player2_*` : `1`, `2` ou `3` |
| `IntervalSec` | `1`      | Délai entre deux requêtes, en secondes. getpaird limite le nombre de requêtes : en dessous de 1 s, il peut répondre *429 Too Many Requests* (le script se met alors en pause tout seul) |
| `OutputDir`   | `output` | Dossier des fichiers `.txt` (relatif au dossier du `.ini`, ou absolu) |
| `SaveRawJson` | `true`   | Garder aussi le JSON brut dans `output/data.json` |
| `CleanStale`  | `true`   | Supprimer les `.txt` qui ne correspondent plus à rien dans le JSON |
| `JsonFile`    | *(vide)* | Rejouer un JSON sauvegardé au lieu d'interroger l'API (vide = direct) |
| `Cookie`      | *(vide)* | Cookie de session getpaird, seulement si l'overlay demande une connexion (voir plus bas) |

Valeurs booléennes : `true` / `false` (ou `oui` / `non`, `yes` / `no`, `1` / `0`).

## Options en ligne de commande

Chaque réglage du `.ini` peut être surchargé pour un lancement, sans modifier le fichier. La ligne de commande est prioritaire sur le `.ini`.

```powershell
# Afficher le slot 1 au lieu de celui du .ini
powershell -ExecutionPolicy Bypass -File .\getpaird_to_txt.ps1 -Slot 1

# Utiliser un autre fichier de configuration (un .ini par tournoi par ex.)
powershell -ExecutionPolicy Bypass -File .\getpaird_to_txt.ps1 -ConfigFile finale.ini

# Une seule requête puis arrêt (pour tester)
powershell -ExecutionPolicy Bypass -File .\getpaird_to_txt.ps1 -Once

# Rejouer un JSON sauvegardé
powershell -ExecutionPolicy Bypass -File .\getpaird_to_txt.ps1 -JsonFile data.json -Once
```

| Option        | Description |
|---------------|-------------|
| `-ConfigFile` | Chemin du `.ini` (défaut : `getpaird_to_txt.ini` à côté du script) |
| `-Url`, `-Slot`, `-IntervalSec`, `-OutputDir`, `-JsonFile` | Surchargent le réglage du même nom |
| `-Once`       | Une seule itération puis arrêt |

Les chemins passés en ligne de commande sont relatifs au dossier courant ; ceux du `.ini` sont relatifs au dossier du `.ini`.

## Fichiers produits (`output/`)

### Match affiché (slot choisi)

| Fichier            | Contenu |
|--------------------|---------|
| `player1_name.txt` | Nom du joueur 1 |
| `player1_life.txt` | Points de vie du joueur 1 |
| `player2_name.txt` | Nom du joueur 2 |
| `player2_life.txt` | Points de vie du joueur 2 |

Les fichiers sont vides si aucun match n'est mis en avant dans ce slot, ou si les PV ne sont pas suivis.

### Matchs mis en avant (`slot1_*`, `slot2_*`, `slot3_*`)

Pour chaque slot : `p1`, `p2`, `p1_username`, `p2_username`, `p1_score`, `p2_score`, `score` (« 2 - 1 »), `draws`, `status`, `bye`, `p1_record`, `p2_record`, `p1_archetype`, `p2_archetype`, `p1_life`, `p2_life`, `table`.

Exemple : `slot2_score.txt`, `slot2_p1_life.txt`.

### Tournoi et round

| Fichier | Contenu |
|---------|---------|
| `tournament_name.txt`, `tournament_game.txt`, `tournament_format.txt`, `tournament_status.txt`, `tournament_twitch_channel.txt` | Infos du tournoi |
| `round_number.txt`, `round_label.txt`, `round_status.txt` | Infos du round en cours |
| `round_timer.txt` | Temps restant au format `mm:ss` (recalculé à chaque requête, `00:00` une fois écoulé) |

### Appariements et classement (un seul fichier chacun)

`pairings.txt` — une ligne par table :

```
Table 255 : alicedupont  0 - 0  bruno.martin@example.com
Table 256 : chloelefevre  1 - 2  Hélène Gérard
```

`standings.txt` — une ligne par joueur :

```
1. gamer42#abcdef  1-0  (3 pts)
2. Fl4m'E  1-0  (3 pts)
```

### Divers

- `data.json` : JSON brut reçu (si `SaveRawJson = true`).
- Le reste du JSON est écrit « à plat » : `mode.txt`, `reveal_archetypes.txt`, `config_slots_2_id.txt`, `life_pairing-<id>_players_0_life.txt`…

## Rejouer un JSON

Utile pour préparer la scène OBS hors tournoi :

1. Récupérer un JSON (`output/data.json` est sauvegardé automatiquement pendant un tournoi).
2. Le copier ailleurs, car `output/data.json` est écrasé à chaque requête.
3. Lancer avec `-JsonFile <fichier> -Once`.

Le timer affichera `00:00` si l'heure de fin du round est passée.

## Overlay qui demande une connexion (`Cookie`)

Si le script affiche *« Overlay link not accessible: getpaird redirects to its login page »*, getpaird exige d'être connecté pour lire l'overlay. Le script peut alors utiliser ta session getpaird :

1. Dans ton navigateur, **se connecter à getpaird**, puis ouvrir l'URL `.../data` de l'overlay : le JSON doit s'afficher.
2. Ouvrir les outils de développement (`F12`) → onglet **Réseau** (Network), puis recharger la page (`F5`).
3. Cliquer sur la requête `data` → **En-têtes** (Headers) → **En-têtes de requête** (Request Headers) → copier toute la valeur de **`Cookie`**.
4. La coller dans le `.ini` : `Cookie = XSRF-TOKEN=...; getpaird_session=...` (avec ou sans le préfixe `Cookie:`).
5. Relancer le script. Il affiche *« Using the getpaird session cookie »* (la valeur n'est jamais affichée).

À savoir :

- **Ce cookie donne accès à ton compte getpaird** : ne partage pas le `.ini` (ni un `.zip` du dossier) tant qu'il le contient. Vider la ligne `Cookie =` avant de partager.
- Le cookie **expire** (déconnexion, ou au bout d'un moment). Le script affiche alors *« the Cookie in the .ini has expired or is invalid »* : recopier un cookie frais et relancer.
- Laisser `Cookie =` vide quand l'overlay est public.

## Notes

- Compatible Windows PowerShell 5.1 (inclus dans Windows).
- Les fichiers `.txt` sont en UTF-8 sans BOM (accents corrects dans OBS).
- Le script doit rester en ASCII (pas d'accents dans `getpaird_to_txt.ps1`), sinon PowerShell 5.1 le lit mal.
- En cas de coupure réseau, l'erreur est affichée une fois, puis « Connection restored. » au retour ; les fichiers gardent leur dernière valeur entre-temps.
