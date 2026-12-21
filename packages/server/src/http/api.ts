import {
  fieldConfigChangeSchema,
  FEATURED_SLOTS,
  lineTemplatesPatchSchema,
  localize,
  loginSchema,
  msg,
  passwordChangeSchema,
  parseLanguage,
  pollingSettingsSchema,
  slotSchema,
  slotTargetSchema,
  sourceSchema,
  stationSchema,
  userInputSchema,
  userPatchSchema,
  type CreatedStation,
  type GameProfile,
  type Language,
  type ProfileView,
  type SourceView,
  type StationLiveState,
  type ReleaseInfo,
  type SessionInfo,
  type TableInfo,
  type Source,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import * as z from 'zod';
import type { SourceManager } from '../sources/source-manager.js';
import type { ServerSettingsFile } from '../storage/settings-file.js';
import type { StationManager } from '../stations/station-manager.js';
import { SIGNED_OUT, type Accounts } from '../users/accounts.js';
import { LoginThrottle } from '../users/login-throttle.js';
import { mayCall, routeAccess, type RouteAccess } from '../users/permissions.js';
import { getVersionInfo } from '../version.js';
import { ApiError, orNotFound, parseBody } from './errors.js';

export interface ApiDeps {
  sources: SourceManager;
  stations: StationManager;
  profiles: readonly GameProfile[];
  accounts: Accounts;
  version: string;
  /** Newer release on GitHub (`UpdateChecker`); absent: not checked. */
  updates?: { readonly latest: ReleaseInfo | null };
  /** Port kept in `server.env`. */
  serverSettings: ServerSettingsFile;
}

interface IdParams {
  id: string;
}
interface SlotParams {
  id: string;
  slotId: string;
}
interface FieldParams {
  id: string;
  fieldId: string;
}
/** `?lang=fr|en`: language of the labels (the server's by default). */
interface LangQuery {
  lang?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Rights of the session making an API request; set before the handlers of non-public routes. */
    principal: SessionInfo | null;
  }
  interface FastifyContextConfig {
    /** Who may call the route (`routeAccess` gives the default). */
    access?: RouteAccess;
  }
}

const PUBLIC = { config: { access: 'public' } } as const;
const OPERATOR = { config: { access: 'operator' } } as const;
const ADMIN = { config: { access: 'admin' } } as const;

const serverSettingsSchema = z.strictObject({ port: z.number().int().min(1).max(65_535) });

// Patches are built from the stored schemas without their `.default()` (which `.partial()`
// would keep): a field left out of a patch stays unchanged.
const { activeIntervalMs, idleIntervalMs } = pollingSettingsSchema.shape;
const source = sourceSchema.shape;
const slot = slotSchema.shape;
const sourcePatchSchema = z.object({
  name: source.name.optional(),
  providerId: source.providerId.optional(),
  enabled: source.enabled.unwrap().optional(),
  config: source.config.unwrap().optional(),
  polling: z
    .object({
      activeIntervalMs: activeIntervalMs.unwrap().optional(),
      idleIntervalMs: idleIntervalMs.unwrap().optional(),
    })
    .optional(),
  profileId: source.profileId.unwrap().optional(),
});
const sourceInputSchema = sourcePatchSchema.extend({
  name: source.name,
  providerId: source.providerId.default('getpaird'),
  config: source.config,
});
const stationInputSchema = stationSchema.pick({ name: true, sourceId: true });
const stationPatchSchema = stationInputSchema.partial().extend({
  templates: lineTemplatesPatchSchema.optional(),
});
const slotPatchSchema = z.object({
  label: slot.label.unwrap().optional(),
  target: slot.target.optional(),
  onNewRound: slot.onNewRound.unwrap().optional(),
  locked: slot.locked.unwrap().optional(),
});
const textSchema = z.object({ text: z.string() });
const targetSchema = z.object({ target: slotTargetSchema });
const setupSchema = userInputSchema.pick({ name: true, password: true });

/**
 * REST API (PLAN.md §13.1, docs/PROTOCOL.md). The managers check the ids: an unknown one
 * throws a `NOT_FOUND` error, answered 404 (`errors.ts`).
 */
export function registerApi(app: FastifyInstance, deps: ApiDeps): void {
  const { sources, stations, profiles, accounts } = deps;

  // Decided on the matched route, never on the raw URL (`/%61pi/…` reaches `/api/…` routes),
  // before the body is read.
  app.decorateRequest('principal', null);
  app.addHook('onRequest', async (request) => {
    const { url, config } = request.routeOptions;
    if (url === undefined || !url.startsWith('/api/')) return;
    const access = routeAccess(request.method, config.access);
    if (access === 'public') return;
    const principal = accounts.authenticate(bearer(request));
    if (principal === null) throw new ApiError(401, 'UNAUTHORIZED', msg.api.unauthorized);
    if (!mayCall(principal.role, access)) throw new ApiError(403, 'FORBIDDEN', msg.api.forbidden);
    request.principal = principal;
  });

  // --- Server ------------------------------------------------------------------------------

  app.get('/api/health', PUBLIC, () => ({ status: 'ok' }));
  app.get('/api/version', PUBLIC, () => getVersionInfo(deps.version, deps.updates?.latest ?? null));

  app.get('/api/settings/server', () => deps.serverSettings.view());
  app.put('/api/settings/server', (request) => {
    const { port } = parseBody(serverSettingsSchema, request.body);
    return deps.serverSettings.setPort(port);
  });

  // --- Accounts ----------------------------------------------------------------------------

  const noAccounts = () => new ApiError(400, 'NO_ACCOUNTS', msg.users.noAccounts);

  // Per address against one guesser, per account against a guesser changing its address. An
  // address that already logged in is spared the account limit: a guesser cannot lock it out.
  const byAddress = new LoginThrottle(5);
  const byAccount = new LoginThrottle(20);
  const knownAddresses = new Set<string>();
  app.post('/api/login', PUBLIC, async (request, reply) => {
    const { name, password } = parseBody(loginSchema, request.body);
    if (!accounts.enabled) throw noAccounts();
    const account = name.trim().normalize('NFC').toLowerCase();
    const known = knownAddresses.has(request.ip);
    const waitMs = Math.max(byAddress.waitMs(request.ip), known ? 0 : byAccount.waitMs(account));
    if (waitMs > 0) {
      const minutes = Math.ceil(waitMs / 60_000);
      void reply.header('retry-after', Math.ceil(waitMs / 1000));
      throw new ApiError(429, 'TOO_MANY_ATTEMPTS', msg.users.tooManyAttempts(minutes));
    }
    byAddress.attempt(request.ip);
    byAccount.attempt(account);
    const result = await accounts.login(name, password);
    if (result === null) throw new ApiError(401, 'BAD_LOGIN', msg.users.badLogin);
    byAddress.succeeded(request.ip);
    byAccount.succeeded(account);
    knownAddresses.delete(request.ip); // moved to the end: the oldest is forgotten first
    knownAddresses.add(request.ip);
    for (const oldest of knownAddresses) {
      if (knownAddresses.size <= 1000) break;
      knownAddresses.delete(oldest);
    }
    return result;
  });

  app.post('/api/logout', OPERATOR, async (request, reply) => {
    const session = bearer(request);
    if (session !== undefined) await accounts.logout(session);
    return reply.code(204).send();
  });

  app.get('/api/me', PUBLIC, (request) => accounts.authenticate(bearer(request)) ?? SIGNED_OUT);

  app.put('/api/me/password', OPERATOR, async (request, reply) => {
    const { current, password } = parseBody(passwordChangeSchema, request.body);
    const user = request.principal?.user;
    const session = bearer(request);
    if (!user || session === undefined) throw noAccounts();
    await accounts.changeOwnPassword(user.id, session, current, password);
    return reply.code(204).send();
  });

  // First administrator, while the dock is still open.
  app.post('/api/setup', async (request, reply) => {
    const result = await accounts.setup(parseBody(setupSchema, request.body));
    return reply.code(201).send(result);
  });

  app.get('/api/users', ADMIN, () => accounts.users);

  app.post('/api/users', async (request, reply) => {
    const created = await accounts.create(parseBody(userInputSchema, request.body));
    return reply.code(201).send(created);
  });

  app.put<{ Params: IdParams }>('/api/users/:id', (request) =>
    accounts.update(request.params.id, parseBody(userPatchSchema, request.body)),
  );

  app.delete<{ Params: IdParams }>('/api/users/:id', async (request, reply) => {
    await accounts.remove(request.params.id);
    return reply.code(204).send();
  });

  // --- Sources -----------------------------------------------------------------------------

  const knownSource = (id: string): Source => orNotFound(sources.get(id), msg.sources.notFound(id));
  const sourceView = (s: Source): SourceView => ({
    ...s,
    secrets: sources.maskedSecrets(s.id),
    state: sources.getState(s.id) ?? null,
    canLogin: sources.supportsLogin(s.id),
  });

  app.get('/api/sources', () => sources.sources.map(sourceView));

  app.post('/api/sources', async (request, reply) => {
    const created = await sources.create(parseBody(sourceInputSchema, request.body));
    return reply.code(201).send(sourceView(created));
  });

  app.get<{ Params: IdParams }>('/api/sources/:id', (request) =>
    sourceView(knownSource(request.params.id)),
  );

  // Secrets sent back masked (`••••`) stay unchanged.
  app.put<{ Params: IdParams }>('/api/sources/:id', async (request) => {
    const patch = parseBody(sourcePatchSchema, request.body);
    return sourceView(await sources.update(request.params.id, patch));
  });

  app.delete<{ Params: IdParams }>('/api/sources/:id', async (request, reply) => {
    await sources.remove(request.params.id);
    return reply.code(204).send();
  });

  app.post<{ Params: IdParams }>('/api/sources/:id/test', OPERATOR, (request) =>
    sources.test(request.params.id),
  );

  app.get<{ Params: IdParams }>(
    '/api/sources/:id/status',
    (request) => sources.getState(knownSource(request.params.id).id) ?? null,
  );

  app.get<{ Params: IdParams }>('/api/sources/:id/tables', (request) => {
    const snapshot = sources.getSnapshot(knownSource(request.params.id).id);
    return snapshot === null ? [] : tablesOf(snapshot);
  });

  // The window can stay open for minutes: the result comes as a `login` WebSocket message.
  app.post<{ Params: IdParams }>('/api/sources/:id/login', OPERATOR, async (request, reply) => {
    const { id } = knownSource(request.params.id);
    if (!sources.supportsLogin(id)) {
      throw new ApiError(400, 'LOGIN_UNSUPPORTED', msg.sources.loginUnsupported);
    }
    void sources.login(id).catch((error: unknown) => console.error(error));
    return reply.code(202).send();
  });

  app.post<{ Params: IdParams }>('/api/sources/:id/logout', async (request, reply) => {
    await sources.logout(request.params.id);
    return reply.code(204).send();
  });

  // --- Stations ----------------------------------------------------------------------------

  app.get('/api/stations', () => stations.stations);

  // The token is only given here and by `POST …/token`: never by a GET.
  app.post('/api/stations', async (request, reply) => {
    const created = await stations.create(parseBody(stationInputSchema, request.body));
    const body: CreatedStation = { station: created, token: stations.token(created.id) };
    return reply.code(201).send(body);
  });

  app.get<{ Params: IdParams }>('/api/stations/:id', (request) =>
    orNotFound(stations.get(request.params.id), msg.stations.notFound(request.params.id)),
  );

  app.put<{ Params: IdParams }>('/api/stations/:id', (request) =>
    stations.update(request.params.id, parseBody(stationPatchSchema, request.body)),
  );

  app.delete<{ Params: IdParams }>('/api/stations/:id', async (request, reply) => {
    await stations.remove(request.params.id);
    return reply.code(204).send();
  });

  app.post<{ Params: IdParams }>('/api/stations/:id/token', async (request) => ({
    token: await stations.regenerateToken(request.params.id),
  }));

  app.get<{ Params: IdParams }>('/api/stations/:id/state', (request): StationLiveState => ({
    slots: stations.slotStatus(request.params.id),
    prompts: stations.prompts(request.params.id),
  }));

  app.post<{ Params: IdParams }>('/api/stations/:id/manual', OPERATOR, (request) =>
    stations.allManual(request.params.id),
  );

  // --- Slots -------------------------------------------------------------------------------

  app.route<{ Params: SlotParams }>({
    method: ['POST', 'PUT'],
    url: '/api/stations/:id/slots/:slotId',
    handler: (request) => {
      const patch = parseBody(slotPatchSchema, request.body);
      return stations.setSlot(request.params.id, { ...patch, id: request.params.slotId });
    },
  });
  app.delete<{ Params: SlotParams }>('/api/stations/:id/slots/:slotId', (request) =>
    stations.removeSlot(request.params.id, request.params.slotId),
  );
  // What an existing slot shows: the only slot change of an operator.
  app.put<{ Params: SlotParams }>('/api/stations/:id/slots/:slotId/target', OPERATOR, (request) => {
    const { target } = parseBody(targetSchema, request.body);
    return stations.setTarget(request.params.id, request.params.slotId, target);
  });
  app.post<{ Params: SlotParams }>('/api/stations/:id/slots/:slotId/lock', OPERATOR, (request) =>
    stations.setLocked(request.params.id, request.params.slotId, true),
  );
  app.post<{ Params: SlotParams }>('/api/stations/:id/slots/:slotId/unlock', OPERATOR, (request) =>
    stations.setLocked(request.params.id, request.params.slotId, false),
  );

  // --- Fields ------------------------------------------------------------------------------

  app.get<{ Params: IdParams; Querystring: LangQuery }>('/api/stations/:id/fields', (request) =>
    stations.fields(request.params.id, languageOf(request.query)),
  );

  // Raw text, for tests and simple integrations.
  app.get<{ Params: FieldParams }>('/api/stations/:id/fields/:fieldId', (request, reply) => {
    const { id, fieldId } = request.params;
    const field = stations.fields(id).find((f) => f.id === fieldId);
    const { value } = orNotFound(field, msg.api.fieldNotFound(fieldId));
    return reply.type('text/plain; charset=utf-8').send(value?.text ?? '');
  });

  // Settings of one level (a field id, or a field without its slot: `p1.name`): the keys given
  // replace the stored ones, a `null` key is removed; a `null` body removes the level.
  app.patch<{ Params: FieldParams }>('/api/stations/:id/fields/:fieldId', OPERATOR, (request) => {
    const change = request.body === null ? null : parseBody(fieldConfigChangeSchema, request.body);
    return stations.setFieldConfig(request.params.id, request.params.fieldId, change);
  });

  app.put<{ Params: FieldParams }>(
    '/api/stations/:id/fields/:fieldId/value',
    OPERATOR,
    (request) => {
      const { text } = parseBody(textSchema, request.body);
      return stations.setManualValue(request.params.id, request.params.fieldId, text);
    },
  );

  app.delete<{ Params: FieldParams }>(
    '/api/stations/:id/fields/:fieldId/value',
    OPERATOR,
    (request) => stations.resetField(request.params.id, request.params.fieldId),
  );

  app.post<{ Params: FieldParams }>(
    '/api/stations/:id/fields/:fieldId/answer',
    OPERATOR,
    async (request, reply) => {
      const { text } = parseBody(textSchema, request.body);
      stations.answerPrompt(request.params.id, request.params.fieldId, text);
      return reply.code(204).send();
    },
  );

  // --- Profiles ----------------------------------------------------------------------------

  const profileView = (p: GameProfile): ProfileView => ({ ...p, name: localize(p.displayName) });

  app.get('/api/profiles', () => profiles.map(profileView));

  app.get<{ Params: IdParams }>('/api/profiles/:id', (request) => {
    const { id } = request.params;
    return profileView(
      orNotFound(
        profiles.find((p) => p.id === id),
        msg.api.profileNotFound(id),
      ),
    );
  });
}

/** Tables of the current round, for the choice of a slot target in the dock. */
function tablesOf(snapshot: TournamentSnapshot): TableInfo[] {
  return snapshot.pairings.map((pairing) => ({
    pairingId: pairing.id,
    table: pairing.table,
    p1: pairing.p1.name,
    p2: pairing.p2?.name ?? null,
    bye: pairing.bye,
    featured: FEATURED_SLOTS.find((n) => snapshot.featured[n] === pairing.id) ?? null,
  }));
}

function languageOf(query: LangQuery): Language | undefined {
  return parseLanguage(query.lang) ?? undefined;
}

function bearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined;
}
