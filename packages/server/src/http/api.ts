import {
  fieldConfigPatchSchema,
  FEATURED_SLOTS,
  localize,
  msg,
  pollingSettingsSchema,
  slotSchema,
  type GameProfile,
  type Source,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { SECRET_MASK, type SourceManager } from '../sources/source-manager.js';
import type { StationManager } from '../stations/station-manager.js';
import { getVersionInfo } from '../version.js';
import type { DockAuth } from './dock-auth.js';
import { ApiError, errorBody, notFound, parseBody } from './errors.js';

export interface ApiDeps {
  sources: SourceManager;
  stations: StationManager;
  profiles: readonly GameProfile[];
  auth: DockAuth;
  version: string;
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

/** Routes reachable without a dock session. */
const PUBLIC_ROUTES = new Set(['/api/health', '/api/version', '/api/login']);

// Patches have no `.default()` (which `.partial()` keeps): a field left out stays unchanged.
const { activeIntervalMs, idleIntervalMs } = pollingSettingsSchema.shape;
const pollingPatchSchema = z.object({
  activeIntervalMs: activeIntervalMs.unwrap().optional(),
  idleIntervalMs: idleIntervalMs.unwrap().optional(),
});
const sourcePatchSchema = z.object({
  name: z.string().trim().min(1).optional(),
  providerId: z.string().min(1).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  enabled: z.boolean().optional(),
  polling: pollingPatchSchema.optional(),
  profileId: z.string().min(1).optional(),
});
const sourceInputSchema = sourcePatchSchema.extend({
  name: z.string().trim().min(1),
  providerId: z.string().min(1).default('getpaird'),
  config: z.record(z.string(), z.unknown()).default({}),
});
const stationInputSchema = z.object({
  name: z.string().trim().min(1),
  sourceId: z.string().min(1),
});
const stationPatchSchema = z.object({
  name: z.string().trim().min(1).optional(),
  sourceId: z.string().min(1).optional(),
  templates: z
    .object({
      pairing: z.string().optional(),
      pairingBye: z.string().optional(),
      standing: z.string().optional(),
    })
    .optional(),
});
const slotPatchSchema = z.object({
  label: slotSchema.shape.label.unwrap().optional(),
  target: slotSchema.shape.target.optional(),
  onNewRound: slotSchema.shape.onNewRound.unwrap().optional(),
  locked: slotSchema.shape.locked.unwrap().optional(),
});
const textSchema = z.object({ text: z.string() });
const loginSchema = z.object({ password: z.string() });

/** REST API (PLAN.md §13.1, docs/PROTOCOL.md). */
export function registerApi(app: FastifyInstance, deps: ApiDeps): void {
  const { sources, stations, profiles, auth } = deps;

  app.addHook('onRequest', async (request) => {
    const path = request.url.split('?')[0] ?? '';
    if (!path.startsWith('/api/') || PUBLIC_ROUTES.has(path)) return;
    if (!auth.allows(bearer(request))) {
      throw new ApiError(401, 'UNAUTHORIZED', msg.api.unauthorized);
    }
  });

  // --- Server ------------------------------------------------------------------------------

  app.get('/api/health', () => ({ status: 'ok' }));
  app.get('/api/version', () => getVersionInfo(deps.version));

  app.post('/api/login', async (request, reply) => {
    const { password } = parseBody(loginSchema, request.body);
    if (!auth.required) throw new ApiError(400, 'NO_PASSWORD', msg.api.noPassword);
    const token = auth.login(password);
    if (token === null) return reply.code(401).send(errorBody('BAD_PASSWORD', msg.api.badPassword));
    return { token };
  });

  app.post('/api/logout', async (request, reply) => {
    const session = bearer(request);
    if (session !== undefined) auth.logout(session);
    return reply.code(204).send();
  });

  // --- Sources -----------------------------------------------------------------------------

  const source = (id: string): Source => {
    const found = sources.get(id);
    if (found === undefined) throw notFound(msg.api.sourceNotFound(id));
    return found;
  };
  const sourceView = (s: Source) => ({
    ...s,
    secrets: sources.maskedSecrets(s.id),
    state: sources.getState(s.id) ?? null,
    canLogin: sources.supportsLogin(s.id),
  });

  app.get('/api/sources', () => sources.sources.map(sourceView));

  app.post('/api/sources', async (request, reply) => {
    const input = parseBody(sourceInputSchema, request.body);
    const created = await sources.create(withoutUndefined(input));
    return reply.code(201).send(sourceView(created));
  });

  app.get<{ Params: IdParams }>('/api/sources/:id', (request) =>
    sourceView(source(request.params.id)),
  );

  app.put<{ Params: IdParams }>('/api/sources/:id', async (request) => {
    const { id } = source(request.params.id);
    const patch = parseBody(sourcePatchSchema, request.body);
    // The dock sends back the masked secrets it was given: they mean "unchanged".
    const config =
      patch.config === undefined
        ? undefined
        : Object.fromEntries(Object.entries(patch.config).filter(([, v]) => v !== SECRET_MASK));
    return sourceView(await sources.update(id, withoutUndefined({ ...patch, config })));
  });

  app.delete<{ Params: IdParams }>('/api/sources/:id', async (request, reply) => {
    await sources.remove(source(request.params.id).id);
    return reply.code(204).send();
  });

  app.post<{ Params: IdParams }>('/api/sources/:id/test', (request) =>
    sources.test(source(request.params.id).id),
  );

  app.get<{ Params: IdParams }>(
    '/api/sources/:id/status',
    (request) => sources.getState(source(request.params.id).id) ?? null,
  );

  app.get<{ Params: IdParams }>('/api/sources/:id/tables', (request) => {
    const snapshot = sources.getSnapshot(source(request.params.id).id);
    return snapshot === null ? [] : tablesOf(snapshot);
  });

  // The window can stay open for minutes: the result comes as a `login` WebSocket message.
  app.post<{ Params: IdParams }>('/api/sources/:id/login', async (request, reply) => {
    const { id } = source(request.params.id);
    if (!sources.supportsLogin(id)) {
      throw new ApiError(400, 'LOGIN_UNSUPPORTED', msg.sources.loginUnsupported);
    }
    void sources.login(id).catch((error: unknown) => console.error(error));
    return reply.code(202).send();
  });

  app.post<{ Params: IdParams }>('/api/sources/:id/logout', async (request, reply) => {
    await sources.logout(source(request.params.id).id);
    return reply.code(204).send();
  });

  // --- Stations ----------------------------------------------------------------------------

  const station = (id: string): string => {
    if (stations.get(id) === undefined) throw notFound(msg.api.stationNotFound(id));
    return id;
  };

  app.get('/api/stations', () => stations.stations);

  // The token is only given here and by `POST …/token`: never by a GET.
  app.post('/api/stations', async (request, reply) => {
    const input = parseBody(stationInputSchema, request.body);
    if (sources.get(input.sourceId) === undefined) {
      throw notFound(msg.api.sourceNotFound(input.sourceId));
    }
    const created = await stations.create(input);
    return reply.code(201).send({ station: created, token: stations.token(created.id) });
  });

  app.get<{ Params: IdParams }>('/api/stations/:id', (request) =>
    stations.get(station(request.params.id)),
  );

  app.put<{ Params: IdParams }>('/api/stations/:id', async (request) => {
    const id = station(request.params.id);
    const patch = parseBody(stationPatchSchema, request.body);
    if (patch.sourceId !== undefined && sources.get(patch.sourceId) === undefined) {
      throw notFound(msg.api.sourceNotFound(patch.sourceId));
    }
    return stations.update(id, withoutUndefined(patch));
  });

  app.delete<{ Params: IdParams }>('/api/stations/:id', async (request, reply) => {
    await stations.remove(station(request.params.id));
    return reply.code(204).send();
  });

  app.post<{ Params: IdParams }>('/api/stations/:id/token', async (request) => ({
    token: await stations.regenerateToken(station(request.params.id)),
  }));

  app.get<{ Params: IdParams }>('/api/stations/:id/state', (request) => {
    const id = station(request.params.id);
    return { slots: stations.slotStatus(id), prompts: stations.prompts(id) };
  });

  app.post<{ Params: IdParams }>('/api/stations/:id/manual', (request) =>
    stations.allManual(station(request.params.id)),
  );

  // --- Slots -------------------------------------------------------------------------------

  const putSlot = async (request: FastifyRequest<{ Params: SlotParams }>) => {
    const id = station(request.params.id);
    const input = parseBody(slotPatchSchema, request.body);
    return stations.setSlot(id, withoutUndefined({ ...input, id: request.params.slotId }));
  };
  app.post<{ Params: SlotParams }>('/api/stations/:id/slots/:slotId', putSlot);
  app.put<{ Params: SlotParams }>('/api/stations/:id/slots/:slotId', putSlot);

  app.delete<{ Params: SlotParams }>('/api/stations/:id/slots/:slotId', (request) =>
    stations.removeSlot(station(request.params.id), request.params.slotId),
  );
  app.post<{ Params: SlotParams }>('/api/stations/:id/slots/:slotId/lock', (request) =>
    stations.setLocked(station(request.params.id), request.params.slotId, true),
  );
  app.post<{ Params: SlotParams }>('/api/stations/:id/slots/:slotId/unlock', (request) =>
    stations.setLocked(station(request.params.id), request.params.slotId, false),
  );

  // --- Fields ------------------------------------------------------------------------------

  app.get<{ Params: IdParams }>('/api/stations/:id/fields', (request) =>
    stations.fields(station(request.params.id)),
  );

  // Raw text, for tests and simple integrations.
  app.get<{ Params: FieldParams }>('/api/stations/:id/fields/:fieldId', (request, reply) => {
    const { fieldId } = request.params;
    const field = stations.fields(station(request.params.id)).find((f) => f.id === fieldId);
    if (field === undefined) throw notFound(msg.api.fieldNotFound(fieldId));
    return reply.type('text/plain; charset=utf-8').send(field.value?.text ?? '');
  });

  // Settings of one level: a field id, or a field without its slot (`p1.name`); `null` removes them.
  app.patch<{ Params: FieldParams }>('/api/stations/:id/fields/:fieldId', (request) => {
    const id = station(request.params.id);
    const patch = request.body === null ? null : parseBody(fieldConfigPatchSchema, request.body);
    return stations.setFieldConfig(id, request.params.fieldId, patch);
  });

  app.put<{ Params: FieldParams }>('/api/stations/:id/fields/:fieldId/value', (request) => {
    const { text } = parseBody(textSchema, request.body);
    return stations.setManualValue(station(request.params.id), request.params.fieldId, text);
  });

  app.delete<{ Params: FieldParams }>('/api/stations/:id/fields/:fieldId/value', (request) =>
    stations.resetField(station(request.params.id), request.params.fieldId),
  );

  app.post<{ Params: FieldParams }>(
    '/api/stations/:id/fields/:fieldId/answer',
    async (request, reply) => {
      const { text } = parseBody(textSchema, request.body);
      stations.answerPrompt(station(request.params.id), request.params.fieldId, text);
      return reply.code(204).send();
    },
  );

  // --- Profiles ----------------------------------------------------------------------------

  const profileView = (p: GameProfile) => ({ ...p, name: localize(p.displayName) });

  app.get('/api/profiles', () => profiles.map(profileView));

  app.get<{ Params: IdParams }>('/api/profiles/:id', (request) => {
    const profile = profiles.find((p) => p.id === request.params.id);
    if (profile === undefined) throw notFound(msg.api.profileNotFound(request.params.id));
    return profileView(profile);
  });
}

/** Tables of the current round, for the choice of a slot target in the dock. */
export function tablesOf(snapshot: TournamentSnapshot) {
  return snapshot.pairings.map((pairing) => ({
    pairingId: pairing.id,
    table: pairing.table,
    p1: pairing.p1.name,
    p2: pairing.p2?.name ?? null,
    bye: pairing.bye,
    featured: FEATURED_SLOTS.find((n) => snapshot.featured[n] === pairing.id) ?? null,
  }));
}

function bearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined;
}

/** Drops `undefined` entries: a field left out of a patch never overrides the current value. */
function withoutUndefined<T extends object>(
  value: T,
): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };
}
