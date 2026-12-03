# Providers — adding a pairing site

🇫🇷 [Version française](../PROVIDERS.md)

A **provider** reads a pairing site and converts it into a `TournamentSnapshot`
(common model defined in `packages/shared/src/models.ts`). The rest of the server
(poller, field resolver, WebSocket) only knows this model.

## Contract

Defined in `packages/server/src/providers/types.ts`:

- `ProviderDefinition<C>`: `id`, `displayName`, `configSchema` (zod, messages translated through `msg`),
  `secretFields` (configuration keys stored in `secrets.json` and masked in the dock),
  `create(config, deps?)`.
- `ProviderInstance`: `fetch(signal)` returns a `TournamentSnapshot` or throws a `ProviderError`
  (`code` + translated message); `testConnection()`; `dispose()`.
- `ProviderDeps` (`fetch`, `readFile`, `now`): injected so that tests need
  neither the network nor the clock.

Error codes (`packages/shared/src/errors.ts`): `AUTH_REJECTED`, `LOGIN_REDIRECT`,
`NOT_JSON`, `TIMEOUT`, `NETWORK`, `PARSE`, `INVALID_CONFIG`, `REPLAY_FILE`, `HTTP_<status>`
(`HTTP_429` carries `retryAfterSec`). The texts live in `packages/shared/src/i18n/fr.ts` and `en.ts`.

## Steps

1. Create `packages/server/src/providers/<site>/` with:
   - `normalize.ts`: **pure** function raw response → `TournamentSnapshot`, lenient
     (missing or badly typed value → empty value rather than an error); keep the response in `raw`;
   - `provider.ts`: configuration schema + `ProviderDefinition`;
   - `*.test.ts` tests on fixtures.
2. Add real **anonymised** responses in `fixtures/<site>/` (see `fixtures/README.md`).
3. Register the provider in `createDefaultRegistry()` (`packages/server/src/providers/registry.ts`).
   The registry validates the raw configuration received from the dock before creating the instance.
4. Put every new user-facing text in both `fr.ts` and `en.ts`.

## Manual testing

```bash
pnpm --filter @texte-distant/server inspect fixtures/getpaird/round-active-life.json
pnpm --filter @texte-distant/server inspect https://getpaird.io/overlay/<token>/data
```

If the overlay requires a login, pass the cookie through the `GETPAIRD_COOKIE` environment
variable (never as an argument, so that it does not stay in the terminal history).
Add `TEXTE_DISTANT_LANG=en` to get the output in English.
