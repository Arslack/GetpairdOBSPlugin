import { Injectable, signal } from '@angular/core';

export interface Notice {
  id: number;
  kind: 'ok' | 'error' | 'info';
  text: string;
}

/** Short messages shown at the bottom of the dock (results, errors). */
@Injectable({ providedIn: 'root' })
export class Notices {
  readonly list = signal<readonly Notice[]>([]);
  private next = 1;

  show(kind: Notice['kind'], text: string, durationMs = kind === 'error' ? 8000 : 4000): void {
    const notice: Notice = { id: this.next++, kind, text };
    this.list.update((list) => [...list, notice]);
    setTimeout(() => this.dismiss(notice.id), durationMs);
  }

  /** Waits for a request; `false` when it failed (the failure is shown here). */
  async run(request: Promise<unknown>): Promise<boolean> {
    return (await this.attempt(request.then(() => true))) === true;
  }

  /** Waits for a request; a failure is shown here and gives `undefined`. */
  async attempt<T>(request: Promise<T>): Promise<T | undefined> {
    try {
      return await request;
    } catch (error) {
      this.show('error', error instanceof Error ? error.message : String(error));
      return undefined;
    }
  }

  dismiss(id: number): void {
    this.list.update((list) => list.filter((n) => n.id !== id));
  }
}
