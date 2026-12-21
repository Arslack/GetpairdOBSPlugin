import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, InjectionToken, signal, type OnDestroy } from '@angular/core';
import {
  PROTOCOL_VERSION,
  promptKey,
  type BrowserLoginOutcome,
  type ClientMessage,
  type FieldValue,
  type ServerMessage,
  type SessionInfo,
  type SlotStatusMessage,
  type SourceState,
  type Station,
  type StationPrompt,
} from '@texte-distant/shared';
import { Subject } from 'rxjs';
import { Session } from './session';

/** What the dock needs from a browser `WebSocket` (replaced in tests). */
export interface LiveSocket {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(data: string): void;
  close(code?: number): void;
}

export const LIVE_SOCKET = new InjectionToken<(url: string) => LiveSocket>('LIVE_SOCKET', {
  factory: () => (url) => new WebSocket(url),
});

/** Delays between reconnection attempts, then the last one again. */
export const RECONNECT_DELAYS_MS = [1000, 2000, 5000, 10_000];

/** Errors after which reconnecting cannot help: a user action is needed. */
const FINAL_ERRORS = new Set(['PROTOCOL_VERSION', 'AUTH_FAILED']);

/**
 * Live connection of the dock to the server (`/ws`, docs/PROTOCOL.md §3): stations, Source
 * states, and the values, prompts and slots of the watched station. Reconnects by itself;
 * after a reconnection the `snapshot` gives the full state back.
 */
@Injectable({ providedIn: 'root' })
export class Live implements OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly session = inject(Session);
  private readonly createSocket = inject(LIVE_SOCKET);

  readonly connected = signal(false);
  /** Rights of the session, as the server last sent them (`account` message). */
  readonly account = signal<SessionInfo | null>(null);
  /** Error that stopped the connection (`PROTOCOL_VERSION`…), `null` otherwise. */
  readonly failure = signal<{ code: string; message: string } | null>(null);
  readonly stations = signal<readonly Station[]>([]);
  readonly sourceStates = signal<Readonly<Record<string, SourceState>>>({});
  readonly stationId = signal<string | null>(null);
  readonly values = signal<Readonly<Record<string, FieldValue>>>({});
  /** Values read from the site (`null`: none), for the "API" column. */
  readonly apiValues = signal<Readonly<Record<string, string | null>>>({});
  readonly prompts = signal<readonly StationPrompt[]>([]);
  readonly slots = signal<readonly SlotStatusMessage[]>([]);
  readonly logins = new Subject<{ sourceId: string; result: BrowserLoginOutcome }>();

  private socket: LiveSocket | null = null;
  /** Session of the current connection, given in its `hello`. */
  private sentToken: string | null = null;

  constructor() {
    // A new session (login, logout) is used at once; after a final error, only `reconnect()`.
    effect(() => {
      const token = this.session.token();
      if (this.started && this.failure() === null && token !== this.sentToken) this.reconnect();
    });
  }
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private started = false;

  /** Connects (once); later calls do nothing. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.connect();
  }

  /** Follows another station (`null`: none): reconnects with a new `hello`. */
  watch(stationId: string | null): void {
    if (stationId === this.stationId()) return;
    this.stationId.set(stationId);
    this.values.set({});
    this.apiValues.set({});
    this.prompts.set([]);
    this.slots.set([]);
    if (this.started) this.reconnect();
  }

  /** New connection now (after a login, a new session…). */
  reconnect(): void {
    this.started = true;
    this.failure.set(null);
    this.attempt = 0;
    this.close();
    this.connect();
  }

  /** Closes the connection until `reconnect()`. */
  disconnect(): void {
    this.started = false;
    this.close();
  }

  ngOnDestroy(): void {
    this.disconnect();
  }

  private connect(): void {
    const url = new URL('../ws', this.document.baseURI);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = this.createSocket(url.href);
    this.socket = socket;
    const token = this.session.token();
    this.sentToken = token;
    socket.onopen = () => {
      const stationId = this.stationId();
      this.send({
        type: 'hello',
        role: 'dock',
        protocolVersion: PROTOCOL_VERSION,
        ...(stationId === null ? {} : { stationId }),
        ...(token === null ? {} : { token }),
      });
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      try {
        this.handle(JSON.parse(String(event.data)) as ServerMessage);
      } catch (error) {
        console.error(error);
      }
    };
    socket.onclose = () => {
      if (this.socket !== socket) return; // replaced on purpose
      this.socket = null;
      this.connected.set(false);
      if (this.started && this.failure() === null) this.scheduleRetry();
    };
  }

  private close(): void {
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
    const socket = this.socket;
    this.socket = null;
    this.connected.set(false);
    socket?.close(1000);
  }

  private scheduleRetry(): void {
    const delay = RECONNECT_DELAYS_MS[Math.min(this.attempt, RECONNECT_DELAYS_MS.length - 1)];
    this.attempt++;
    this.retry = setTimeout(() => {
      this.retry = null;
      if (this.started) this.connect();
    }, delay);
  }

  private send(message: ClientMessage): void {
    this.socket?.send(JSON.stringify(message));
  }

  private handle(message: ServerMessage): void {
    switch (message.type) {
      case 'welcome':
        this.attempt = 0;
        this.connected.set(true);
        this.failure.set(null);
        return;
      case 'ping':
        this.send({ type: 'pong' });
        return;
      case 'pong':
        return;
      case 'error':
        if (FINAL_ERRORS.has(message.code)) {
          this.failure.set({ code: message.code, message: message.message });
          if (message.code === 'AUTH_FAILED') this.session.expire();
        } else if (message.code === 'STATION_NOT_FOUND') {
          this.watch(null); // removed meanwhile: carry on without a station
        }
        return;
      case 'account':
        this.account.set(message.account);
        return;
      case 'stations':
        this.stations.set(message.stations);
        return;
      case 'sourceStatus':
        this.sourceStates.update((states) => ({ ...states, [message.sourceId]: message.state }));
        return;
      case 'login':
        this.logins.next({ sourceId: message.sourceId, result: message.result });
        return;
    }
    // Messages of the watched station.
    if (message.stationId !== this.stationId()) return;
    switch (message.type) {
      case 'snapshot':
        this.values.set(message.values);
        this.apiValues.set(message.apiValues ?? {});
        this.prompts.set(message.prompts ?? []);
        this.slots.set(message.slots ?? []);
        return;
      case 'values':
        this.values.update((values) => ({ ...values, ...message.values }));
        return;
      case 'apiValues':
        this.apiValues.update((values) => ({ ...values, ...message.values }));
        return;
      case 'prompt':
        this.prompts.update((prompts) => [...without(prompts, message.prompt), message.prompt]);
        return;
      case 'promptClosed':
        this.prompts.update((prompts) => without(prompts, message.prompt));
        return;
      case 'slots':
        this.slots.set(message.slots);
        return;
    }
  }
}

function without(prompts: readonly StationPrompt[], prompt: StationPrompt): StationPrompt[] {
  const key = promptKey(prompt);
  return prompts.filter((p) => promptKey(p) !== key);
}
