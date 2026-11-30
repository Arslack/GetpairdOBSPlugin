# Fixtures

Réponses JSON de l'API getpaird (`/overlay/<token>/data`) **anonymisées**, utilisées par les tests
et par le mode rejeu du serveur.

## getpaird

| Fichier                           | Cas                                                                   |
| --------------------------------- | --------------------------------------------------------------------- |
| `getpaird/round-active-life.json` | Ronde 2 en cours, 8 tables, match du slot 2 avec points de vie suivis |

Les autres cas (ronde en pause, entre deux rondes, bye, `life` vide `[]`) sont pour l'instant
dérivés de ce fichier dans les tests (`normalize.test.ts`). Des réponses réelles pour ces cas
restent bienvenues.

## Ajouter une réponse

⚠️ Avant d'ajouter un fichier : remplacer les noms, pseudos, adresses e-mail, URL de profil et le nom
du tournoi, et vérifier qu'il ne contient ni URL d'overlay réelle ni cookie. Garder les cas
utiles aux tests (accents, apostrophes, `#tag`, pseudo en forme d'e-mail) avec des valeurs fictives
(`@example.com`).
