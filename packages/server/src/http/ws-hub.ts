import type { EventEmitter } from 'node:events';
import {
  clientMessageSchema,
  msg,
  PING_INTERVAL_SEC,
  PROTOCOL_ERRORS,
  PROTOCOL_VERSION,
  type ClientRole,
  type FieldInfo,
  type FieldValue,
  type HelloMessage,
  type Language,
  type ProtocolErrorCode,
  type ServerMessage,
  type Station,
} from '@texte-distant/shared';
import { errorDetail } from '../util.js';
import type { AppDeps } from './app.js';

/** What the hub needs from a WebSocket connection (`ws` socket). */
export interface HubSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  terminate(): void;
  on(event: 'message', listener: (data: unknown) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
}

interface Client {
  socket: HubSocket;
  /** `null` until the `hello` is accepted. */
  role: ClientRole | null;
  stationId: string | null;
  /** Dock session given in the `hello`, checked again when the accounts change. */
  session: string | undefined;
  /** Fields sent to a plugin (`null`: all). */
  fields: ReadonlySet<string> | null;
  /** Language of the field labels sent to a plugin (`undefined`: the server's). */
  language: Language | undefined;
  /** Sent something since the last ping. */
  alive: boolean;
}

export type WsHubDeps = Omit<AppDeps, 'profiles'>;

/**
 * WebSocket side of the server (PLAN.md §13.2, docs/PROTOCOL.md): checks each `hello`, sends
 * the state of the station at connection, then only what changes. Plugins only get the values
 * of their station; docks also get prompts, slots, Source states and station lists.
 */
export class WsHub {
  private readonly clients = new Set<Client>();
  /** Undoes what `start()` did. */
  private readonly cleanups: (() => void)[] = [];

  constructor(private readonly deps: WsHubDeps) {}

  start(): void {
    const { sources, stations } = this.deps;
    this.listen(stations, 'values', (stationId, values) => {
      for (const client of this.clients) {
        if (client.role === null || client.stationId !== stationId) continue;
        const sent = visible(client, values);
        if (Object.keys(sent).length > 0) send(client, { type: 'values', stationId, values: sent });
      }
    });
    this.listen(stations, 'apiValues', (stationId, values) =>
      this.toDocks({ type: 'apiValues', stationId, values }, stationId),
    );
    this.listen(stations, 'prompt', (stationId, prompt) =>
      this.toDocks({ type: 'prompt', stationId, prompt }, stationId),
    );
    this.listen(stations, 'promptClosed', (stationId, prompt) =>
      this.toDocks({ type: 'promptClosed', stationId, prompt }, stationId),
    );
    this.listen(stations, 'slots', (stationId, slots) =>
      this.toDocks({ type: 'slots', stationId, slots }, stationId),
    );
    this.listen(stations, 'stations', (list: readonly Station[]) => {
      this.toDocks({ type: 'stations', stations: list });
      for (const client of this.clients) {
        if (client.stationId !== null && !list.some((s) => s.id === client.stationId)) {
          this.fail(client, 'STATION_NOT_FOUND', msg.stations.notFound(client.stationId));
        }
      }
    });
    this.listen(stations, 'catalog', (stationId) => {
      // Built once per language, whatever the number of plugins on the station.
      const lists = new Map<Language | undefined, string>();
      for (const client of this.clients) {
        if (client.role !== 'plugin' || client.stationId !== stationId) continue;
        let data = lists.get(client.language);
        if (data === undefined) {
          data = catalogMessage(stationId, stations.catalog(stationId, client.language));
          lists.set(client.language, data);
        }
        client.socket.send(data);
      }
    });
    this.listen(stations, 'token', (stationId) => {
      for (const client of this.clients) {
        if (client.role === 'plugin' && client.stationId === stationId) {
          this.fail(client, 'TOKEN_CHANGED', msg.ws.tokenChanged);
        }
      }
    });
    // Docks learn their new rights (role changed); those without a valid session go: logout,
    // removed account, new password, or first account for a dock that was open.
    this.listen(this.deps.accounts, 'change', () => {
      for (const client of this.clients) {
        if (client.role !== 'dock') continue;
        const account = this.deps.accounts.authenticate(client.session);
        if (account !== null) send(client, { type: 'account', account });
        else if (client.session === undefined) {
          this.fail(client, 'AUTH_REQUIRED', msg.ws.authRequired);
        } else this.fail(client, 'AUTH_FAILED', msg.ws.authFailed);
      }
    });
    this.listen(sources, 'state', (sourceId, state) =>
      this.toDocks({ type: 'sourceStatus', sourceId, state }),
    );
    this.listen(sources, 'login', (sourceId, result) =>
      this.toDocks({ type: 'login', sourceId, result }),
    );

    const timer = setInterval(
      () => this.ping(),
      this.deps.pingIntervalMs ?? PING_INTERVAL_SEC * 1000,
    );
    timer.unref();
    this.cleanups.push(() => clearInterval(timer));
  }

  stop(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    for (const client of this.clients) client.socket.close(1001);
    this.clients.clear();
  }

  attach(socket: HubSocket): void {
    const client: Client = {
      socket,
      role: null,
      stationId: null,
      session: undefined,
      fields: null,
      language: undefined,
      alive: true,
    };
    this.clients.add(client);
    socket.on('close', () => this.clients.delete(client));
    socket.on('message', (data) => this.onMessage(client, data));
  }

  private listen<E extends Record<keyof E, unknown[]>, K extends keyof E & string>(
    emitter: EventEmitter<E>,
    event: K,
    listener: (...args: E[K]) => void,
  ): void {
    // The typed overloads of EventEmitter do not accept a generic event name.
    const untyped = emitter as unknown as EventEmitter;
    const handler = listener as (...args: unknown[]) => void;
    untyped.on(event, handler);
    this.cleanups.push(() => untyped.off(event, handler));
  }

  private onMessage(client: Client, data: unknown): void {
    client.alive = true;
    let json: unknown;
    try {
      json = JSON.parse(String(data));
    } catch (error) {
      this.reject(client, msg.ws.badMessage(errorDetail(error)));
      return;
    }
    const parsed = clientMessageSchema.safeParse(json);
    if (!parsed.success) {
      this.reject(client, msg.ws.badMessage(errorDetail(parsed.error)));
      return;
    }
    const message = parsed.data;
    if (message.type === 'ping') send(client, { type: 'pong' });
    else if (message.type === 'hello') this.hello(client, message);
    else if (client.role === null) this.fail(client, 'HELLO_REQUIRED', msg.ws.helloRequired);
  }

  private hello(client: Client, hello: HelloMessage): void {
    const { stations, sources, accounts, version } = this.deps;
    if (client.role !== null) {
      this.reject(client, msg.ws.badMessage('hello'));
      return;
    }
    if (hello.protocolVersion !== PROTOCOL_VERSION) {
      const text = msg.ws.protocolVersion(hello.protocolVersion, PROTOCOL_VERSION);
      this.fail(client, 'PROTOCOL_VERSION', text);
      return;
    }
    // Authentication first: an unknown station must not be told apart from a wrong token.
    const stationId = hello.stationId ?? null;
    const known = stationId !== null && stations.get(stationId) !== undefined;
    const account = hello.role === 'dock' ? accounts.authenticate(hello.token) : null;
    const allowed =
      hello.role === 'plugin'
        ? known && hello.token !== undefined && stations.verifyToken(stationId, hello.token)
        : account !== null;
    if (!allowed) {
      this.fail(client, 'AUTH_FAILED', msg.ws.authFailed);
      return;
    }
    if (stationId !== null && !known) {
      this.fail(client, 'STATION_NOT_FOUND', msg.stations.notFound(stationId));
      return;
    }

    client.role = hello.role;
    client.stationId = stationId;
    // Only an account's session is checked again: an open dock may send an old one, ignored.
    client.session = account?.user ? hello.token : undefined;
    // Only a plugin chooses its fields: the dock shows them all.
    client.fields =
      hello.role === 'plugin' && hello.subscribe !== 'all' ? new Set(hello.subscribe) : null;
    client.language = hello.language;
    send(client, { type: 'welcome', serverVersion: version, protocolVersion: PROTOCOL_VERSION });

    if (account !== null) {
      send(client, { type: 'account', account });
      send(client, { type: 'stations', stations: stations.stations });
      for (const source of sources.sources) {
        const state = sources.getState(source.id);
        if (state !== undefined) send(client, { type: 'sourceStatus', sourceId: source.id, state });
      }
    }
    if (stationId !== null) {
      send(client, {
        type: 'snapshot',
        stationId,
        values: visible(client, stations.values(stationId)),
        ...(client.role === 'dock'
          ? {
              prompts: stations.prompts(stationId),
              slots: stations.slotStatus(stationId),
              apiValues: stations.apiValues(stationId),
            }
          : {}),
      });
      if (client.role === 'plugin') {
        client.socket.send(catalogMessage(stationId, stations.catalog(stationId, client.language)));
      }
    }
  }

  private toDocks(message: ServerMessage, stationId?: string): void {
    const data = JSON.stringify(message);
    for (const client of this.clients) {
      if (client.role !== 'dock') continue;
      if (stationId !== undefined && client.stationId !== stationId) continue;
      client.socket.send(data);
    }
  }

  /** Error that ends the connection. */
  private fail(client: Client, code: ProtocolErrorCode, message: string): void {
    send(client, { type: 'error', code, message });
    client.socket.close(PROTOCOL_ERRORS[code], code);
    this.clients.delete(client);
  }

  /** Bad message: ends a connection not yet accepted, only reported to an accepted one. */
  private reject(client: Client, message: string): void {
    if (client.role === null) this.fail(client, 'BAD_MESSAGE', message);
    else send(client, { type: 'error', code: 'BAD_MESSAGE', message });
  }

  private ping(): void {
    for (const client of this.clients) {
      if (!client.alive) {
        client.socket.terminate();
        this.clients.delete(client);
        continue;
      }
      client.alive = false;
      send(client, { type: 'ping' });
    }
  }
}

function send(client: Client, message: ServerMessage): void {
  client.socket.send(JSON.stringify(message));
}

/** `catalog` message of a station, serialised. */
function catalogMessage(stationId: string, fields: FieldInfo[]): string {
  const message: ServerMessage = { type: 'catalog', stationId, fields };
  return JSON.stringify(message);
}

/** The values a client asked for. */
function visible(client: Client, values: Record<string, FieldValue>): Record<string, FieldValue> {
  const { fields } = client;
  if (fields === null) return values;
  return Object.fromEntries(Object.entries(values).filter(([id]) => fields.has(id)));
}
