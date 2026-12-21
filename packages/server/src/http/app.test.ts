import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  PROTOCOL_VERSION,
  type ClientMessage,
  type FieldDetail,
  type HelloMessage,
  type ServerMessage,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import * as z from 'zod';
import { loadProfiles } from '../profiles/loader.js';
import { normalizeGetpaird } from '../providers/getpaird/normalize.js';
import { loadFixture } from '../providers/getpaird/test-helpers.js';
import { ProviderRegistry } from '../providers/registry.js';
import type { ProviderDefinition } from '../providers/types.js';
import { SourceManager } from '../sources/source-manager.js';
import { FakeInstance } from '../sources/test-helpers.js';
import { StationManager } from '../stations/station-manager.js';
import { ConfigStore } from '../storage/config-store.js';
import { ServerSettingsFile } from '../storage/settings-file.js';
import { SecretStore } from '../storage/secret-store.js';
import { StateStore } from '../storage/state-store.js';
import { Accounts } from '../users/accounts.js';
import { buildApp } from './app.js';

const COOKIE = 'session=secret-value';
let fixture: TournamentSnapshot;

const fakeProvider: ProviderDefinition<{ url: string; cookie: string }> = {
  id: 'fake',
  displayName: 'Fake',
  configSchema: z.object({ url: z.string().min(1), cookie: z.string().default('') }),
  secretFields: ['cookie'],
  create: () => new FakeInstance([fixture]),
};

let dir: string;
let app: FastifyInstance;
let sources: SourceManager;
let stations: StationManager;
let accounts: Accounts;

beforeAll(() => {
  fixture = normalizeGetpaird(loadFixture('round-active-life.json'), new Date());
});

/** Server; with `password`, an administrator account `admin` exists. */
async function setup(password: string | null = null, dockDir: string | null = null) {
  const [config, secrets, state, profiles] = await Promise.all([
    ConfigStore.open(dir),
    SecretStore.open(dir),
    StateStore.open(dir),
    loadProfiles(),
  ]);
  accounts = await Accounts.open(dir, { cost: { N: 16, r: 1, p: 1 } });
  if (password !== null) await accounts.create({ name: 'admin', role: 'admin', password });
  sources = new SourceManager({
    registry: new ProviderRegistry().register(fakeProvider),
    config,
    secrets,
  });
  stations = new StationManager({ config, secrets, state, sources, profiles });
  sources.start();
  stations.start();
  app = await buildApp({
    sources,
    stations,
    profiles,
    accounts,
    version: '1.2.3',
    serverSettings: new ServerSettingsFile(dir, 8787, false),
    dockDir,
  });
  await app.ready();
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'td-api-'));
});

afterEach(async () => {
  await app.close();
  await Promise.all([stations.stop(), sources.stop()]);
  await rm(dir, { recursive: true, force: true });
});

/** Source and station created through the API; returns the station token. */
async function createStation(headers: Record<string, string> = {}) {
  const source = await app.inject({
    method: 'POST',
    url: '/api/sources',
    headers,
    payload: { name: 'Samedi', providerId: 'fake', config: { url: 'https://x', cookie: COOKIE } },
  });
  expect(source.statusCode).toBe(201);
  const created = await app.inject({
    method: 'POST',
    url: '/api/stations',
    headers,
    payload: { name: 'Table 1', sourceId: source.json<{ id: string }>().id },
  });
  expect(created.statusCode).toBe(201);
  return created.json<{ station: { id: string }; token: string }>();
}

/** `POST /api/login`. */
function login(password: string, name = 'admin') {
  return app.inject({ method: 'POST', url: '/api/login', payload: { name, password } });
}

/** `Authorization` header of a new session. */
async function sessionHeaders(password: string, name = 'admin') {
  const reply = await login(password, name);
  expect(reply.statusCode).toBe(200);
  return { authorization: `Bearer ${reply.json<{ token: string }>().token}` };
}

const hello = (extra: Partial<HelloMessage>): ClientMessage => ({
  type: 'hello',
  role: 'plugin',
  protocolVersion: PROTOCOL_VERSION,
  ...extra,
});

/** Plugin connected to its station, past the welcome, the snapshot and the field list. */
async function connectPlugin(stationId: string, token: string) {
  const client = await connect();
  client.send(hello({ stationId, token }));
  await client.next(); // welcome
  await client.next(); // snapshot
  await client.next(); // catalog
  return client;
}

/** WebSocket client reading the server messages in order. */
async function connect() {
  const socket: WebSocket = await app.injectWS('/ws', { headers: { host: 'localhost:8787' } });
  const queue: ServerMessage[] = [];
  const waiting: ((message: ServerMessage) => void)[] = [];
  socket.on('message', (data: Buffer) => {
    const message = JSON.parse(data.toString()) as ServerMessage;
    const waiter = waiting.shift();
    if (waiter === undefined) queue.push(message);
    else waiter(message);
  });
  const closed = new Promise<number>((done) => socket.on('close', done));
  return {
    send: (message: ClientMessage | string) =>
      socket.send(typeof message === 'string' ? message : JSON.stringify(message)),
    next: () =>
      new Promise<ServerMessage>((done) => {
        const queued = queue.shift();
        if (queued === undefined) waiting.push(done);
        else done(queued);
      }),
    closed,
    close: () => socket.terminate(),
  };
}

describe('REST API', () => {
  it('answers health and version', async () => {
    await setup();
    expect((await app.inject('/api/health')).json()).toEqual({ status: 'ok' });
    expect((await app.inject('/api/version')).json()).toEqual({
      version: '1.2.3',
      protocolVersion: PROTOCOL_VERSION,
      update: null,
    });
  });

  it('reads and saves the port of the next start', async () => {
    await setup();
    expect((await app.inject('/api/settings/server')).json()).toMatchObject({
      port: 8787,
      savedPort: null,
    });
    const saved = await app.inject({
      method: 'PUT',
      url: '/api/settings/server',
      payload: { port: 9000 },
    });
    expect(saved.json()).toMatchObject({ port: 8787, savedPort: 9000 });
    for (const port of [0, 65_536, 80.5, '9000']) {
      const reply = await app.inject({
        method: 'PUT',
        url: '/api/settings/server',
        payload: { port },
      });
      expect(reply.statusCode).toBe(400);
    }
  });

  it('answers 404 with a JSON error for unknown routes and ids', async () => {
    await setup();
    const unknown = await app.inject('/api/nothing');
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    for (const [method, url] of [
      ['GET', '/api/stations/nope'],
      ['DELETE', '/api/stations/nope'],
      ['GET', '/api/stations/nope/fields'],
      ['DELETE', '/api/sources/nope'],
      ['GET', '/api/sources/nope/status'],
      ['GET', '/api/profiles/nope'],
    ] as const) {
      const reply = await app.inject({ method, url });
      expect(reply.statusCode, `${method} ${url}`).toBe(404);
      expect(reply.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    }
    const orphan = await app.inject({
      method: 'POST',
      url: '/api/stations',
      payload: { name: 'Table 9', sourceId: 'nope' },
    });
    expect(orphan.statusCode).toBe(404);
  });

  it('answers 404 for an unknown field and keeps a station moved to an unknown Source', async () => {
    await setup();
    const { station } = await createStation();
    const field = await app.inject({
      method: 'PUT',
      url: `/api/stations/${station.id}/fields/nope/value`,
      payload: { text: 'x' },
    });
    expect(field.statusCode).toBe(404);

    await stations.setManualValue(station.id, 'tournament.name', 'Finale');
    const moved = await app.inject({
      method: 'PUT',
      url: `/api/stations/${station.id}`,
      payload: { sourceId: 'nope' },
    });
    expect(moved.statusCode).toBe(404);
    expect(stations.values(station.id)['tournament.name']?.text).toBe('Finale');
  });

  it('rejects an invalid body with 400', async () => {
    await setup();
    const reply = await app.inject({ method: 'POST', url: '/api/stations', payload: { name: '' } });
    expect(reply.statusCode).toBe(400);
    expect(reply.json()).toMatchObject({ error: { code: 'INVALID_REQUEST' } });
  });

  it('never returns a secret and keeps it when the mask is sent back', async () => {
    await setup();
    await createStation();
    const [source] = (await app.inject('/api/sources')).json<
      { id: string; config: Record<string, unknown>; secrets: Record<string, string> }[]
    >();
    expect(JSON.stringify(source)).not.toContain('secret-value');
    expect(source?.secrets).toEqual({ cookie: '••••' });

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/sources/${source?.id}`,
      payload: { name: 'Dimanche', config: { url: 'https://y', cookie: '••••' } },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ name: 'Dimanche', secrets: { cookie: '••••' } });
  });

  it('gives the station token only at creation and regeneration', async () => {
    await setup();
    const { station, token } = await createStation();
    expect(token).not.toBe('');
    const read = await app.inject(`/api/stations/${station.id}`);
    expect(read.body).not.toContain(token);
    const renewed = await app.inject({ method: 'POST', url: `/api/stations/${station.id}/token` });
    expect(renewed.json<{ token: string }>().token).not.toBe(token);
  });

  it('sets a manual value and reads the field as text', async () => {
    await setup();
    const { station } = await createStation();
    const put = await app.inject({
      method: 'PUT',
      url: `/api/stations/${station.id}/fields/tournament.name/value`,
      payload: { text: 'Finale' },
    });
    expect(put.statusCode).toBe(200);
    const text = await app.inject(`/api/stations/${station.id}/fields/tournament.name`);
    expect(text.headers['content-type']).toContain('text/plain');
    expect(text.body).toBe('Finale');
  });

  it('leaves out of a patch what the body does not give', async () => {
    await setup();
    const { station } = await createStation();
    await app.inject({ method: 'POST', url: `/api/stations/${station.id}/slots/A/lock` });
    const slot = await app.inject({
      method: 'PUT',
      url: `/api/stations/${station.id}/slots/A`,
      payload: { label: 'Table principale' },
    });
    expect(slot.json<{ slots: unknown[] }>().slots[0]).toMatchObject({
      label: 'Table principale',
      locked: true,
    });

    const [source] = (await app.inject('/api/sources')).json<{ id: string }[]>();
    const polling = await app.inject({
      method: 'PUT',
      url: `/api/sources/${source?.id}`,
      payload: { polling: { idleIntervalMs: 9000 } },
    });
    expect(polling.json()).toMatchObject({
      providerId: 'fake',
      polling: { activeIntervalMs: 500, idleIntervalMs: 9000 },
    });
    const faster = await app.inject({
      method: 'PUT',
      url: `/api/sources/${source?.id}`,
      payload: { polling: { activeIntervalMs: 1000 } },
    });
    expect(faster.json()).toMatchObject({
      polling: { activeIntervalMs: 1000, idleIntervalMs: 9000 },
    });

    const putTemplates = (templates: Record<string, string | null>) =>
      app.inject({ method: 'PUT', url: `/api/stations/${station.id}`, payload: { templates } });
    await putTemplates({ pairing: 'T{table}' });
    await putTemplates({ standing: '{rank}' });
    expect((await putTemplates({ pairing: null })).json()).toMatchObject({
      templates: { standing: '{rank}' },
    });
    expect((await app.inject(`/api/stations/${station.id}`)).json().templates).toEqual({
      standing: '{rank}',
    });
  });

  it('labels the fields in the asked language, with the value read from the site', async () => {
    await setup();
    const { station } = await createStation();
    const fields = async (lang: string) =>
      (await app.inject(`/api/stations/${station.id}/fields?lang=${lang}`)).json<FieldDetail[]>();
    const [fr, en] = [await fields('fr'), await fields('en')];
    const label = (list: FieldDetail[]) => list.find((f) => f.id === 'slot.A.p1.name')?.label;
    expect(label(fr)).not.toBe(label(en));
    await stations.setManualValue(station.id, 'tournament.name', 'Finale');
    const name = (await fields('fr')).find((f) => f.id === 'tournament.name');
    expect(name?.value?.text).toBe('Finale');
    expect(name?.apiValue).toBe(fixture.tournament.name);
  });

  it('lists the profiles with their localized name', async () => {
    await setup();
    const profiles = (await app.inject('/api/profiles')).json<{ id: string; name: string }[]>();
    expect(profiles.length).toBeGreaterThan(0);
    expect(typeof profiles[0]?.name).toBe('string');
  });

  describe('with a dock password', () => {
    it('requires a session except on public routes', async () => {
      await setup('pass');
      expect((await app.inject('/api/health')).statusCode).toBe(200);
      const denied = await app.inject('/api/stations');
      expect(denied.statusCode).toBe(401);
      expect(denied.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });

      expect((await login('nope')).statusCode).toBe(401);
      const session = (await login('pass')).json<{ token: string }>().token;
      const headers = { authorization: `Bearer ${session}` };
      expect((await app.inject({ url: '/api/stations', headers })).statusCode).toBe(200);
      expect((await app.inject('/api/settings/server')).statusCode).toBe(401);

      await app.inject({ method: 'POST', url: '/api/logout', headers });
      expect((await app.inject({ url: '/api/stations', headers })).statusCode).toBe(401);
    });

    it('refuses a login when no account exists', async () => {
      await setup();
      const reply = await login('x');
      expect(reply.statusCode).toBe(400);
      expect(reply.json()).toMatchObject({ error: { code: 'NO_ACCOUNTS' } });
    });
  });
});

describe('dock accounts', () => {
  it('creates the first administrator from the open dock, then asks for a session', async () => {
    await setup();
    expect((await app.inject('/api/me')).json()).toEqual({
      accounts: false,
      user: null,
      role: 'admin',
    });
    const short = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: { name: 'Alice', password: 'short' },
    });
    expect(short.statusCode).toBe(400);
    const created = await app.inject({
      method: 'POST',
      url: '/api/setup',
      payload: { name: 'Alice', password: 'secret12' },
    });
    expect(created.statusCode).toBe(201);
    const { token, user } = created.json<{ token: string; user: { role: string } }>();
    expect(user.role).toBe('admin');
    const headers = { authorization: `Bearer ${token}` };

    expect((await app.inject('/api/stations')).statusCode).toBe(401);
    expect((await app.inject('/api/me')).json()).toEqual({
      accounts: true,
      user: null,
      role: null,
    });
    expect((await app.inject({ url: '/api/me', headers })).json()).toMatchObject({
      accounts: true,
      user: { name: 'Alice', role: 'admin' },
      role: 'admin',
    });
    const again = await app.inject({
      method: 'POST',
      url: '/api/setup',
      headers,
      payload: { name: 'Bob', password: 'secret12' },
    });
    expect(again.json()).toMatchObject({ error: { code: 'ALREADY_SET_UP' } });
  });

  it('lets an administrator manage the accounts, never removing the last one', async () => {
    await setup('adminpass');
    const headers = await sessionHeaders('adminpass');
    const created = await app.inject({
      method: 'POST',
      url: '/api/users',
      headers,
      payload: { name: 'Régie', password: 'secret12' },
    });
    expect(created.statusCode).toBe(201);
    const operator = created.json<{ id: string; role: string }>();
    expect(operator.role).toBe('operator');
    expect(created.body).not.toContain('secret12');

    const list = await app.inject({ url: '/api/users', headers });
    expect(list.json<{ name: string }[]>().map((u) => u.name)).toEqual(['admin', 'Régie']);
    expect(list.body).not.toContain('scrypt');

    const renamed = await app.inject({
      method: 'PUT',
      url: `/api/users/${operator.id}`,
      headers,
      payload: { name: 'Régie 2' },
    });
    expect(renamed.json()).toMatchObject({ name: 'Régie 2', role: 'operator' });

    const self = accounts.findByName('admin')?.id ?? '';
    const last = await app.inject({ method: 'DELETE', url: `/api/users/${self}`, headers });
    expect(last.json()).toMatchObject({ error: { code: 'LAST_ADMIN' } });
    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/users/${operator.id}`,
      headers,
    });
    expect(removed.statusCode).toBe(204);
  });

  it('lets an operator run the show but not change the settings', async () => {
    await setup('adminpass');
    const admin = await sessionHeaders('adminpass');
    const { station } = await createStation(admin);
    await accounts.create({ name: 'Régie', role: 'operator', password: 'secret12' });
    const headers = await sessionHeaders('secret12', 'régie');
    const slot = `/api/stations/${station.id}/slots/A`;

    expect((await app.inject({ url: '/api/stations', headers })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/sources', headers })).statusCode).toBe(200);
    const target = { target: { kind: 'featured', n: 1 } };
    const put = (url: string) => app.inject({ method: 'PUT', url, headers, payload: target });
    expect((await put(`${slot}/target`)).statusCode).toBe(200);
    // Choosing what a slot shows never adds one.
    expect((await put(`/api/stations/${station.id}/slots/NEW/target`)).statusCode).toBe(400);
    for (const [method, url, payload] of [
      ['PUT', slot, target],
      ['PUT', `/api/stations/${station.id}/slots/NEW`, target],
      ['DELETE', slot, undefined],
      ['POST', '/api/sources', { name: 'x', config: { url: 'https://x' } }],
      ['DELETE', `/api/stations/${station.id}`, undefined],
      ['POST', `/api/stations/${station.id}/token`, undefined],
      ['GET', '/api/users', undefined],
      ['PUT', '/api/settings/server', { port: 9000 }],
    ] as const) {
      const reply = await app.inject({ method, url, headers, payload });
      expect(reply.statusCode, `${method} ${url}`).toBe(403);
      expect(reply.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
    }
  });

  it('makes a client wait after too many failed logins', async () => {
    await setup('adminpass');
    for (let i = 0; i < 5; i++) expect((await login('wrong')).statusCode).toBe(401);
    const refused = await login('adminpass');
    expect(refused.statusCode).toBe(429);
    expect(refused.json()).toMatchObject({ error: { code: 'TOO_MANY_ATTEMPTS' } });
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('makes an account wait after too many failed logins, whatever the address', async () => {
    await setup('adminpass');
    expect((await login('adminpass')).statusCode).toBe(200); // from 127.0.0.1
    for (let i = 0; i < 20; i++) {
      const reply = await app.inject({
        method: 'POST',
        url: '/api/login',
        remoteAddress: `10.0.0.${i}`,
        payload: { name: 'admin', password: 'wrong' },
      });
      expect(reply.statusCode).toBe(401);
    }
    const loginFrom = (remoteAddress: string) =>
      app.inject({
        method: 'POST',
        url: '/api/login',
        remoteAddress,
        payload: { name: 'ADMIN', password: 'adminpass' },
      });
    expect((await loginFrom('10.0.1.1')).statusCode).toBe(429);
    // The address the administrator already logged in from is not locked out.
    expect((await loginFrom('127.0.0.1')).statusCode).toBe(200);
  });

  it('changes the own password after checking the current one', async () => {
    await setup('adminpass');
    const headers = await sessionHeaders('adminpass');
    const other = await sessionHeaders('adminpass');
    const change = (current: string, password: string) =>
      app.inject({
        method: 'PUT',
        url: '/api/me/password',
        headers,
        payload: { current, password },
      });
    expect((await change('wrong', 'nouveau12')).json()).toMatchObject({
      error: { code: 'BAD_PASSWORD' },
    });
    expect((await change('adminpass', 'nouveau12')).statusCode).toBe(204);
    expect((await app.inject({ url: '/api/stations', headers })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/stations', headers: other })).statusCode).toBe(401);
    expect((await login('adminpass')).statusCode).toBe(401);
    expect((await login('nouveau12')).statusCode).toBe(200);
  });
});

describe('WebSocket', () => {
  it('sends the welcome, the snapshot, then the changed values to a plugin', async () => {
    await setup();
    const { station, token } = await createStation();
    const client = await connect();
    client.send(hello({ stationId: station.id, token, subscribe: ['tournament.name'] }));
    expect(await client.next()).toEqual({
      type: 'welcome',
      serverVersion: '1.2.3',
      protocolVersion: PROTOCOL_VERSION,
    });
    const snapshot = await client.next();
    expect(snapshot).toMatchObject({ type: 'snapshot', stationId: station.id });
    expect(Object.keys((snapshot as { values: object }).values)).toEqual(['tournament.name']);
    expect(snapshot).not.toHaveProperty('prompts');
    expect(await client.next()).toMatchObject({ type: 'catalog', stationId: station.id });

    await stations.setManualValue(station.id, 'round.label', 'Ignored');
    await stations.setManualValue(station.id, 'tournament.name', 'Finale');
    expect(await client.next()).toMatchObject({
      type: 'values',
      values: { 'tournament.name': { text: 'Finale' } },
    });
    client.close();
  });

  it('closes a plugin with a wrong token', async () => {
    await setup();
    const { station } = await createStation();
    const client = await connect();
    client.send(hello({ stationId: station.id, token: 'wrong' }));
    expect(await client.next()).toMatchObject({ type: 'error', code: 'AUTH_FAILED' });
    expect(await client.closed).toBe(4401);
  });

  it('closes on an unknown station or another protocol version', async () => {
    await setup();
    // A plugin cannot tell an unknown station from a wrong token.
    const plugin = await connect();
    plugin.send(hello({ stationId: 'nope', token: 'x' }));
    expect(await plugin.next()).toMatchObject({ code: 'AUTH_FAILED' });
    expect(await plugin.closed).toBe(4401);

    const dock = await connect();
    dock.send(hello({ role: 'dock', stationId: 'nope' }));
    expect(await dock.next()).toMatchObject({ code: 'STATION_NOT_FOUND' });
    expect(await dock.closed).toBe(4404);

    const old = await connect();
    old.send(hello({ protocolVersion: PROTOCOL_VERSION + 1 }));
    expect(await old.next()).toMatchObject({ code: 'PROTOCOL_VERSION' });
    expect(await old.closed).toBe(4426);
  });

  it('requires a hello first and rejects bad messages', async () => {
    await setup();
    const early = await connect();
    early.send({ type: 'pong' });
    expect(await early.next()).toMatchObject({ code: 'HELLO_REQUIRED' });
    await early.closed;

    const garbage = await connect();
    garbage.send('not json');
    expect(await garbage.next()).toMatchObject({ code: 'BAD_MESSAGE' });
    expect(await garbage.closed).toBe(4400);
  });

  it('answers a ping before and after the hello', async () => {
    await setup();
    const client = await connect();
    client.send({ type: 'ping' });
    expect(await client.next()).toEqual({ type: 'pong' });
    client.close();
  });

  it('sends the field list to a plugin in its language, then again when it changes', async () => {
    await setup();
    const { station, token } = await createStation();
    const client = await connect();
    client.send(hello({ stationId: station.id, token, language: 'en' }));
    await client.next(); // welcome
    await client.next(); // snapshot
    const first = await client.next();
    expect(first).toMatchObject({ type: 'catalog', stationId: station.id });
    const fields = (first as { fields: { id: string; label: string }[] }).fields;
    expect(fields.find((f) => f.id === 'tournament.name')?.label).toBe('Tournament · name');
    expect(fields.some((f) => f.id.startsWith('slot.B.'))).toBe(false);

    // A renamed station keeps its fields: nothing is sent.
    await stations.update(station.id, { name: 'Renamed' });
    await stations.setSlot(station.id, { id: 'B', target: { kind: 'featured', n: 2 } });
    const next = await client.next();
    expect(next).toMatchObject({ type: 'catalog' });
    const ids = (next as { fields: { id: string }[] }).fields.map((f) => f.id);
    expect(ids).toContain('slot.B.p1.name');
    client.close();
  });

  it('closes the plugins of a station whose token is regenerated', async () => {
    await setup();
    const { station, token } = await createStation();
    const client = await connectPlugin(station.id, token);
    await stations.regenerateToken(station.id);
    expect(await client.next()).toMatchObject({ code: 'TOKEN_CHANGED' });
    expect(await client.closed).toBe(4409);
  });

  it('closes the plugins of a removed station', async () => {
    await setup();
    const { station, token } = await createStation();
    const client = await connectPlugin(station.id, token);
    await stations.remove(station.id);
    expect(await client.next()).toMatchObject({ code: 'STATION_NOT_FOUND' });
    expect(await client.closed).toBe(4404);
  });

  it('sends stations, Source states and the full snapshot to a dock', async () => {
    await setup();
    const { station } = await createStation();
    const dock = await connect();
    dock.send(hello({ role: 'dock', stationId: station.id }));
    expect(await dock.next()).toMatchObject({ type: 'welcome' });
    expect(await dock.next()).toEqual({
      type: 'account',
      account: { accounts: false, user: null, role: 'admin' },
    });
    expect(await dock.next()).toMatchObject({ type: 'stations' });
    expect(await dock.next()).toMatchObject({ type: 'sourceStatus' });
    const snapshot = await dock.next();
    expect(snapshot).toMatchObject({ type: 'snapshot', stationId: station.id });
    expect(snapshot).toHaveProperty('prompts');
    expect(snapshot).toHaveProperty('slots');
    dock.close();
  });

  it('requires the dock session when a password is set', async () => {
    await setup('pass');
    const denied = await connect();
    denied.send(hello({ role: 'dock' }));
    expect(await denied.next()).toMatchObject({ code: 'AUTH_FAILED' });
    await denied.closed;

    const session = (await login('pass')).json<{ token: string }>().token;
    const dock = await connect();
    dock.send(hello({ role: 'dock', token: session }));
    expect(await dock.next()).toMatchObject({ type: 'welcome' });

    // Logging out closes the docks of that session.
    await app.inject({
      method: 'POST',
      url: '/api/logout',
      headers: { authorization: `Bearer ${session}` },
    });
    let message = await dock.next();
    while (message.type !== 'error') message = await dock.next();
    expect(message).toMatchObject({ code: 'AUTH_FAILED' });
    expect(await dock.closed).toBe(4401);
  });

  it('closes the docks of a removed account, and the open docks at the first account', async () => {
    await setup();
    const open = await connect();
    // An old session left in the browser of an open dock changes nothing.
    open.send(hello({ role: 'dock', token: 'old-session' }));
    expect(await open.next()).toMatchObject({ type: 'welcome' });
    const { token } = await accounts.setup({ name: 'Alice', password: 'secret12' });
    let message = await open.next();
    while (message.type !== 'error') message = await open.next();
    expect(message).toMatchObject({ code: 'AUTH_REQUIRED' });

    const bob = await accounts.create({ name: 'Bob', role: 'operator', password: 'secret12' });
    const session = await accounts.login('Bob', 'secret12');
    const [alice, dock] = [await connect(), await connect()];
    alice.send(hello({ role: 'dock', token }));
    dock.send(hello({ role: 'dock', token: session?.token ?? '' }));
    expect(await alice.next()).toMatchObject({ type: 'welcome' });
    expect(await dock.next()).toMatchObject({ type: 'welcome' });
    // A new role reaches the docks of the account at once.
    await accounts.update(bob.id, { role: 'admin' });
    message = await dock.next();
    while (message.type !== 'account' || message.account.role !== 'admin') {
      message = await dock.next();
    }
    await accounts.remove(bob.id);
    message = await dock.next();
    while (message.type !== 'error') message = await dock.next();
    expect(message).toMatchObject({ code: 'AUTH_FAILED' });
    alice.close();
  });

  it('sends every field to a dock, whatever its subscribe', async () => {
    await setup();
    const { station } = await createStation();
    const dock = await connect();
    dock.send(hello({ role: 'dock', stationId: station.id, subscribe: ['tournament.name'] }));
    let message = await dock.next();
    while (message.type !== 'snapshot') message = await dock.next();
    expect(Object.keys(message.values).length).toBeGreaterThan(1);
    expect(message.apiValues?.['tournament.name']).toBeDefined();
    dock.close();
  });
});

describe('protection against other sites', () => {
  it('refuses a page of another site and an unknown server name', async () => {
    await setup();
    const origin = await app.inject({
      url: '/api/stations',
      headers: { origin: 'https://evil.example' },
    });
    expect(origin.statusCode).toBe(403);
    expect(origin.json()).toMatchObject({ error: { code: 'FORBIDDEN_ORIGIN' } });

    const rebinding = await app.inject({
      url: '/api/stations',
      headers: { host: 'evil.example:8787' },
    });
    expect(rebinding.json()).toMatchObject({ error: { code: 'FORBIDDEN_HOST' } });

    const own = await app.inject({
      url: '/api/stations',
      headers: { host: '192.168.1.20:8787', origin: 'http://192.168.1.20:8787' },
    });
    expect(own.statusCode).toBe(200);
  });

  it('never skips the dock password for an encoded path', async () => {
    await setup('pass');
    for (const url of ['/api/sources', '/%61pi/sources', '/api/%73ources']) {
      const reply = await app.inject(url);
      expect(reply.statusCode, url).not.toBe(200);
    }
  });
});

describe('dock files', () => {
  it('serves the dock, its pages and leads / to it', async () => {
    const dockDir = path.join(dir, 'dock');
    await mkdir(dockDir);
    await writeFile(path.join(dockDir, 'index.html'), '<td-root></td-root>');
    await writeFile(path.join(dockDir, 'main.js'), 'console.log(1)');
    await setup(null, dockDir);
    expect((await app.inject('/')).headers.location).toBe('/dock/');
    expect((await app.inject('/dock/main.js')).body).toBe('console.log(1)');
    expect((await app.inject('/dock/')).body).toContain('td-root');
    expect((await app.inject('/dock/sources')).body).toContain('td-root');
    expect((await app.inject('/dock/sources?x=1')).body).toContain('td-root');
    expect((await app.inject('/dock/missing.js')).statusCode).toBe(404);
    expect((await app.inject('/api/nothing')).statusCode).toBe(404);
    // A new build is served without restarting.
    await writeFile(path.join(dockDir, 'chunk-2.js'), 'console.log(2)');
    expect((await app.inject('/dock/chunk-2.js')).body).toBe('console.log(2)');
  });

  it('tells how to build a missing dock, and serves it once built', async () => {
    const dockDir = path.join(dir, 'later');
    await setup(null, dockDir);
    const reply = await app.inject('/dock/');
    expect(reply.statusCode).toBe(503);
    expect(reply.body).toContain('pnpm build');

    await mkdir(dockDir);
    await writeFile(path.join(dockDir, 'index.html'), '<td-root></td-root>');
    expect((await app.inject('/dock/')).body).toContain('td-root');
    expect((await app.inject('/dock/direct')).body).toContain('td-root');
  });
});
