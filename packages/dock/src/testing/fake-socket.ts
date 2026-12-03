import type { Provider } from '@angular/core';
import type { ClientMessage, ServerMessage } from '@texte-distant/shared';
import { LIVE_SOCKET, type LiveSocket } from '../app/core/live';

/** In-memory `WebSocket` for the tests: records what the dock sends, replays server messages. */
export class FakeSocket implements LiveSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  readonly sent: ClientMessage[] = [];
  closed = false;

  constructor(readonly url: string) {}

  send(data: string): void {
    this.sent.push(JSON.parse(data) as ClientMessage);
  }

  close(): void {
    this.closed = true;
  }

  /** The server accepts the connection. */
  open(): void {
    this.onopen?.(new Event('open'));
  }

  receive(message: ServerMessage): void {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(message) }));
  }

  /** The connection drops (server stopped…). */
  drop(): void {
    this.onclose?.(new CloseEvent('close'));
  }
}

/** Sockets created by the dock, and the provider making them fake. */
export function fakeSockets(): { sockets: FakeSocket[]; provider: Provider } {
  const sockets: FakeSocket[] = [];
  const create = (url: string): FakeSocket => {
    const socket = new FakeSocket(url);
    sockets.push(socket);
    return socket;
  };
  return { sockets, provider: { provide: LIVE_SOCKET, useValue: create } };
}

/** Socket number `index` (the last one by default); fails the test when there is none. */
export function socketAt(sockets: readonly FakeSocket[], index = -1): FakeSocket {
  const socket = sockets.at(index);
  if (socket === undefined) throw new Error(`no socket #${index}`);
  return socket;
}
