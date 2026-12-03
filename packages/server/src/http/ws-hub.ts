import {
  clientMessageSchema,
  msg,
  PING_INTERVAL_SEC,
  PROTOCOL_VERSION,
  type ClientRole,
  type FieldValue,
  type ProtocolErrorCode,
  type ServerMessage,
  type SourceState,
  type Station,
  type StationPrompt,
} from '@texte-distant/shared';
import type { BrowserLoginResult } from '../browser/login.js';
import type { SourceManager } from '../sources/source-manager.js';
import type { SlotStatus, StationManager } from '../stations/station-manager.js';
import { errorDetail } from '../util.js';
import { sameSecret, type DockAuth } from './dock-auth.js';

/** What the hub needs from a WebSocket connection (`ws` socket). */
export interface HubSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  terminate(): void;
  on(event: 'message', listener: (data: unknown) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
}

/** Close codes sent with a protocol error (4000 + HTTP-like status). */
export const CLOSE_CODES: Record<ProtocolErrorCode, number> = {
  BAD_MESSAGE: 4400,
  HELLO_REQUIRED: 4400,
  AUTH_FAILED: 4401,
  STATION_NOT_FOUND: 4404,
  TOKEN_CHANGED: 4409,
  PROTOCOL_VERSION: 4426,
};

interface Client {
  socket: HubSocket;
  /** `null` until the `hello` is accepted. */
  role: ClientRole | null;
  stationId: string | null;
  /** Fields sent to a plugin (`null`: all). */
  fields: ReadonlySet<string> | null;
  /** Answered the last ping. */
  alive: boolean;
}

export interface WsHubDeps {
  sources: SourceManager;
  stations: StationManager;
  auth: DockAuth;
  version: string;
  pingIntervalMs?: number;
}

/**
 * WebSocket side of the server (PLAN.md §13.2, docs/PROTOCOL.md): checks each `hello`, sends
 * the state of the station at connection, then only what changes. Plugins only get the values
 * of their station; docks also get prompts, slots, Source states and station lists.
 */
export class WsHub {
  private readonly clients = new Set<Client>();
  private pingTimer: NodeJS.Timeout | null = null;

  private readonly onValues = (stationId: string, values: Record<string, FieldValue>) => {
    for (const client of this.clientsOf(stationId)) {
      const sent = client.fields === null ? values : pick(values, client.fields);
      if (Object.keys(sent).length > 0) send(client, { type: 'values', stationId, values: sent });
    }
  };
  private readonly onPrompt = (stationId: string, prompt: StationPrompt) =>
    this.toDocks({ type: 'prompt', stationId, prompt }, stationId);
  private readonly onPromptClosed = (stationId: string, prompt: StationPrompt) =>
    this.toDocks({ type: 'promptClosed', stationId, prompt }, stationId);
  private readonly onSlots = (stationId: string, slots: SlotStatus[]) =>
    this.toDocks({ type: 'slots', stationId, slots }, stationId);
  private readonly onStations = (stations: readonly Station[]) => {
    this.toDocks({ type: 'stations', stations });
    for (const client of this.clients) {
      if (client.stationId !== null && !stations.some((s) => s.id === client.stationId)) {
        this.fail(client, 'STATION_NOT_FOUND', msg.ws.stationNotFound(client.stationId));
      }
    }
  };
  private readonly onToken = (stationId: string) => {
    for (const client of this.clientsOf(stationId)) {
      if (client.role === 'plugin') this.fail(client, 'TOKEN_CHANGED', msg.ws.tokenChanged);
    }
  };
  private readonly onSourceState = (sourceId: string, state: SourceState) =>
    this.toDocks({ type: 'sourceStatus', sourceId, state });
  // The cookie of a successful login never leaves the server.
  private readonly onLogin = (sourceId: string, result: BrowserLoginResult) =>
    this.toDocks({
      type: 'login',
      sourceId,
      result: result.ok
        ? { ok: true, message: result.message }
        : { ok: false, reason: result.reason, message: result.message },
    });

  constructor(private readonly deps: WsHubDeps) {}

  start(): void {
    const { sources, stations } = this.deps;
    stations.on('values', this.onValues);
    stations.on('prompt', this.onPrompt);
    stations.on('promptClosed', this.onPromptClosed);
    stations.on('slots', this.onSlots);
    stations.on('stations', this.onStations);
    stations.on('token', this.onToken);
    sources.on('state', this.onSourceState);
    sources.on('login', this.onLogin);
    const interval = this.deps.pingIntervalMs ?? PING_INTERVAL_SEC * 1000;
    this.pingTimer = setInterval(() => this.ping(), interval);
    this.pingTimer.unref();
  }

  stop(): void {
    const { sources, stations } = this.deps;
    stations.off('values', this.onValues);
    stations.off('prompt', this.onPrompt);
    stations.off('promptClosed', this.onPromptClosed);
    stations.off('slots', this.onSlots);
    stations.off('stations', this.onStations);
    stations.off('token', this.onToken);
    sources.off('state', this.onSourceState);
    sources.off('login', this.onLogin);
    if (this.pingTimer !== null) clearInterval(this.pingTimer);
    this.pingTimer = null;
    for (const client of this.clients) client.socket.close(1001);
    this.clients.clear();
  }

  /** Number of accepted connections (tests, diagnostics). */
  get connections(): number {
    return [...this.clients].filter((c) => c.role !== null).length;
  }

  attach(socket: HubSocket): void {
    const client: Client = { socket, role: null, stationId: null, fields: null, alive: true };
    this.clients.add(client);
    socket.on('close', () => this.clients.delete(client));
    socket.on('message', (data) => this.onMessage(client, data));
  }

  private onMessage(client: Client, data: unknown): void {
    client.alive = true;
    let json: unknown;
    try {
      json = JSON.parse(String(data));
    } catch (error) {
      this.reject(client, 'BAD_MESSAGE', msg.ws.badMessage(errorDetail(error)));
      return;
    }
    const parsed = clientMessageSchema.safeParse(json);
    if (!parsed.success) {
      this.reject(client, 'BAD_MESSAGE', msg.ws.badMessage(errorDetail(parsed.error)));
      return;
    }
    const message = parsed.data;
    if (message.type === 'ping') send(client, { type: 'pong' });
    else if (message.type === 'hello') this.hello(client, message);
    else if (client.role === null) this.fail(client, 'HELLO_REQUIRED', msg.ws.helloRequired);
  }

  private hello(
    client: Client,
    hello: Extract<ReturnType<typeof clientMessageSchema.parse>, { type: 'hello' }>,
  ): void {
    const { stations, sources, auth, version } = this.deps;
    if (client.role !== null) {
      send(client, { type: 'error', code: 'BAD_MESSAGE', message: msg.ws.badMessage('hello') });
      return;
    }
    if (hello.protocolVersion !== PROTOCOL_VERSION) {
      this.fail(
        client,
        'PROTOCOL_VERSION',
        msg.ws.protocolVersion(hello.protocolVersion, PROTOCOL_VERSION),
      );
      return;
    }
    const stationId = hello.stationId ?? null;
    if (stationId !== null && stations.get(stationId) === undefined) {
      this.fail(client, 'STATION_NOT_FOUND', msg.ws.stationNotFound(stationId));
      return;
    }
    const allowed =
      hello.role === 'plugin'
        ? stationId !== null && this.tokenMatches(stationId, hello.token)
        : auth.allows(hello.token);
    if (!allowed) {
      this.fail(client, 'AUTH_FAILED', msg.ws.authFailed);
      return;
    }

    client.role = hello.role;
    client.stationId = stationId;
    client.fields = hello.subscribe === 'all' ? null : new Set(hello.subscribe);
    send(client, { type: 'welcome', serverVersion: version, protocolVersion: PROTOCOL_VERSION });

    if (client.role === 'dock') {
      send(client, { type: 'stations', stations: stations.stations });
      for (const source of sources.sources) {
        const state = sources.getState(source.id);
        if (state !== undefined) send(client, { type: 'sourceStatus', sourceId: source.id, state });
      }
    }
    if (stationId !== null) {
      const values = stations.values(stationId);
      send(client, {
        type: 'snapshot',
        stationId,
        values: client.fields === null ? values : pick(values, client.fields),
        ...(client.role === 'dock'
          ? { prompts: stations.prompts(stationId), slots: stations.slotStatus(stationId) }
          : {}),
      });
    }
  }

  private tokenMatches(stationId: string, token: string | undefined): boolean {
    if (token === undefined || token === '') return false;
    try {
      return sameSecret(token, this.deps.stations.token(stationId));
    } catch {
      return false; // no token stored for the station
    }
  }

  private clientsOf(stationId: string): Client[] {
    return [...this.clients].filter((c) => c.role !== null && c.stationId === stationId);
  }

  private toDocks(message: ServerMessage, stationId?: string): void {
    for (const client of this.clients) {
      if (client.role !== 'dock') continue;
      if (stationId !== undefined && client.stationId !== stationId) continue;
      send(client, message);
    }
  }

  /** Error that ends the connection. */
  private fail(client: Client, code: ProtocolErrorCode, message: string): void {
    send(client, { type: 'error', code, message });
    client.socket.close(CLOSE_CODES[code], code);
    this.clients.delete(client);
  }

  /** Bad message: ends a connection not yet accepted, only reported to an accepted one. */
  private reject(client: Client, code: ProtocolErrorCode, message: string): void {
    if (client.role === null) this.fail(client, code, message);
    else send(client, { type: 'error', code, message });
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

function pick(values: Record<string, FieldValue>, fields: ReadonlySet<string>) {
  return Object.fromEntries(Object.entries(values).filter(([id]) => fields.has(id)));
}
