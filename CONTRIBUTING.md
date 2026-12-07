# Contribuer

🇬🇧 [English version](CONTRIBUTING.en.md)

Le plan de référence est [`PLAN.md`](PLAN.md) ; les règles de code sont dans [`CLAUDE.md`](CLAUDE.md).
Le projet est sous licence GPL-2.0-or-later ([`LICENSE`](LICENSE)) : une contribution est publiée
sous cette même licence.

## Branches

```
<type>/<jalon ou ticket>-<description-en-3-mots>
```

| Type       | Usage                                          | Exemple                                |
| ---------- | ---------------------------------------------- | -------------------------------------- |
| `feature/` | nouvelle fonctionnalité                        | `feature/M4-websocket-server-protocol` |
| `bugfix/`  | correction de bug                              | `bugfix/12-timer-freeze-outage`        |
| `hotfix/`  | correction de bug sur la branche de production | `hotfix/15-secret-key-missing`         |
| `refacto/` | remaniement du code                            | `refacto/M4-split-station-manager`     |

- Jalon en majuscule (`M4`, comme dans `PLAN.md`) ; ticket = numéro de l'issue GitHub (`12`).
- Description en anglais, en minuscules, mots séparés par des tirets.

## Commits

```
type(sujet-en-2-mots) : <jalon ou ticket> : <description en 4-5 mots>
```

Exemple : `feat(color-rules) : M4 : lock default color rules`

| Type      | Usage                                                          |
| --------- | -------------------------------------------------------------- |
| `feat`    | nouvelle fonctionnalité                                        |
| `bugfix`  | correction de bug (pas `fix`)                                  |
| `refacto` | même comportement, moins de code ou renommage (pas `refactor`) |
| `perf`    | performances                                                   |
| `style`   | mise en forme uniquement                                       |
| `docs`    | documentation                                                  |
| `test`    | tests                                                          |
| `build`   | build, dépendances, empaquetage                                |
| `ci`      | intégration continue                                           |
| `chore`   | entretien divers                                               |

- Description en anglais, 4 à 5 mots au plus ; pas de liste à puces dans le corps du message.
- **Corrections demandées en revue de PR** : `refacto/<jalon> : <description en 4-5 mots>`
  (toujours `refacto`, même pour un bug ou un message), sur la dernière branche de la pile de PR ;
  le relecteur est prévenu par un commentaire sur la PR.

## Pull requests

- Une PR par fonctionnalité ou par correction.
- Titre au format d'un commit (il devient le message du commit de fusion), en anglais.
- Description en anglais, courte, en un seul paragraphe, sans sections « Changes » ni « To check ».
- Titre et description sont montrés à l'utilisateur avant l'ouverture de la PR.
- Fusion en un seul commit (squash) de préférence. Exception : des PR empilées sont fusionnées
  de bas en haut avec des commits de fusion, via l'API `merge-async` de GitHub.

## Contrôle automatique

Le workflow `conventions.yml` (job `conventions`) vérifie, sur chaque pull request et à chaque
changement de son titre, le nom de la branche, le titre de la PR et
chaque commit (hors commits de fusion), avec [`scripts/check-conventions.js`](scripts/check-conventions.js).
En local :

```bash
BRANCH=$(git branch --show-current) node scripts/check-conventions.js origin/main HEAD
```

Le plugin OBS (`obs-plugin/`) a son propre workflow (`obs-plugin.yml` : tests du cœur, builds Windows et
Ubuntu), lancé quand il change. Son code C++ suit le `.clang-format` d'OBS :

```bash
clang-format -i $(git ls-files 'obs-plugin/src/*.cpp' 'obs-plugin/src/*.hpp' 'obs-plugin/tests/*.cpp' | grep -v third-party)
```

## Publier une version

Une version ([SemVer](https://semver.org/lang/fr/)) vaut pour le serveur, le dock et le plugin OBS.

1. Sur une branche (`feature/<jalon>-…`), fixer la version : `node scripts/release-version.js set X.Y.Z`
   (les `package.json`, `obs-plugin/buildspec.json`, et la section `[Unreleased]` de `CHANGELOG.md` devient
   `[X.Y.Z] - date`). Pull request, fusion.
2. Sur `main` à jour : `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. Le workflow `release.yml` vérifie que le tag correspond aux versions et au CHANGELOG, construit le
   serveur (installateur Windows, `.deb`, exécutables portables), le plugin (`obs-plugin.yml`) et publie
   la Release avec les notes du CHANGELOG et `SHA256SUMS.txt`.

Le serveur et le plugin proposent alors la mise à jour (voir [`docs/INSTALL.md`](docs/INSTALL.md#4-mises-à-jour)).
Avant de publier : la vérification manuelle de [`docs/PLUGIN.md`](docs/PLUGIN.md#8-vérification-manuelle).

Une Release publiée n'est jamais remplacée ni supprimée : ses fichiers servent à revenir en
arrière (voir [`docs/INSTALL.md`](docs/INSTALL.md#revenir-à-une-version-précédente)). Une version
défectueuse se corrige par une nouvelle version (`X.Y.Z+1`), pas en déplaçant le tag.
