# Providers — ajouter un site de pairing

🇬🇧 [English version](en/PROVIDERS.md)

Un **provider** lit un site de pairing et le convertit en `TournamentSnapshot`
(modèle commun défini dans `packages/shared/src/models.ts`). Le reste du serveur
(poller, résolveur de champs, WebSocket) ne connaît que ce modèle.

## Contrat

Défini dans `packages/server/src/providers/types.ts` :

- `ProviderDefinition<C>` : `id`, `displayName`, `configSchema` (zod, messages en français),
  `secretFields` (clés de la configuration stockées dans `secrets.json` et masquées dans le dock),
  `create(config, deps?)`.
- `ProviderInstance` : `fetch(signal)` renvoie un `TournamentSnapshot` ou lève une `ProviderError`
  (`code` + message en français) ; `testConnection()` ; `dispose()`.
- `ProviderDeps` (`fetch`, `readFile`, `now`) : injectés pour que les tests n'aient besoin
  ni du réseau ni de l'horloge.

Codes d'erreur (`packages/shared/src/errors.ts`) : `AUTH_REJECTED`, `LOGIN_REDIRECT`,
`NOT_JSON`, `TIMEOUT`, `NETWORK`, `PARSE`, `INVALID_CONFIG`, `REPLAY_FILE`, `HTTP_<status>`
(`HTTP_429` porte `retryAfterSec`). Les textes sont regroupés dans `packages/shared/src/i18n/fr.ts`.

## Étapes

1. Créer `packages/server/src/providers/<site>/` avec :
   - `normalize.ts` : fonction **pure** réponse brute → `TournamentSnapshot`, tolérante
     (valeur absente ou mal typée → valeur vide plutôt qu'une erreur) ; garder la réponse dans `raw` ;
   - `provider.ts` : schéma de configuration + `ProviderDefinition` ;
   - des tests `*.test.ts` sur des fixtures.
2. Ajouter des réponses réelles **anonymisées** dans `fixtures/<site>/` (voir `fixtures/README.md`).
3. Enregistrer le provider dans `createDefaultRegistry()` (`packages/server/src/providers/registry.ts`).
   Le registre valide la configuration brute reçue du dock avant de créer l'instance.

## Tester à la main

```bash
pnpm --filter @texte-distant/server inspect fixtures/getpaird/round-active-life.json
pnpm --filter @texte-distant/server inspect https://getpaird.io/overlay/<token>/data
```

Si l'overlay demande une connexion, passer le cookie par la variable d'environnement
`GETPAIRD_COOKIE` (jamais en argument, pour qu'il ne reste pas dans l'historique du terminal).
