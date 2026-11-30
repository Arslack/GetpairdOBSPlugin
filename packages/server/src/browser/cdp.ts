/** Minimal socket surface used by `CdpConnection`, so that tests can provide a fake one. */
export interface CdpSocket {
  send(data: string): void;
  close(): void;
  onMessage(listener: (data: unknown) => void): void;
  onClose(listener: () => void): void;
}

interface Pending {
  resolve(result: unknown): void;
  reject(error: Error): void;
}

/**
 * Tiny Chrome DevTools Protocol client (request / response only, no events): enough to read
 * cookies and close the browser without a heavy dependency such as Puppeteer.
 */
export class CdpConnection {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private closed = false;

  constructor(private readonly socket: CdpSocket) {
    socket.onMessage((data) => this.onMessage(data));
    socket.onClose(() => this.fail(new Error('DevTools connection closed')));
  }

  /** Connects with Node's built-in WebSocket client. */
  static connect(url: string, timeoutMs = 5_000): Promise<CdpConnection> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`DevTools connection timed out (${url})`));
      }, timeoutMs);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(
          new CdpConnection({
            send: (data) => ws.send(data),
            close: () => ws.close(),
            onMessage: (listener) =>
              ws.addEventListener('message', (event) => listener(event.data)),
            onClose: (listener) => ws.addEventListener('close', listener),
          }),
        );
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`DevTools connection failed (${url})`));
      });
    });
  }

  send<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (this.closed) return Promise.reject(new Error('DevTools connection closed'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: (result) => resolve(result as T), reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close(): void {
    if (this.closed) return;
    this.socket.close();
    this.fail(new Error('DevTools connection closed'));
  }

  private onMessage(data: unknown): void {
    if (typeof data !== 'string') return;
    let message: { id?: unknown; result?: unknown; error?: { message?: unknown } };
    try {
      message = JSON.parse(data) as typeof message;
    } catch {
      return;
    }
    if (typeof message.id !== 'number') return; // protocol event: not used
    const pending = this.pending.get(message.id);
    if (pending === undefined) return;
    this.pending.delete(message.id);
    if (message.error !== undefined) {
      pending.reject(new Error(String(message.error.message ?? 'DevTools error')));
    } else {
      pending.resolve(message.result);
    }
  }

  private fail(error: Error): void {
    this.closed = true;
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }
}
