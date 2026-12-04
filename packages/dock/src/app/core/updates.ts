import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import type { VersionInfo } from '@texte-distant/shared';
import { Api } from './api';
import { Live } from './live';
import { readStored, writeStored } from './storage';

const IGNORED_KEY = 'td.ignoredUpdate';
const REFRESH_MS = 6 * 60 * 60 * 1000;

/** Version of the server and newer release it found on GitHub (`GET /api/version`). */
@Injectable({ providedIn: 'root' })
export class Updates {
  private readonly api = inject(Api);
  private readonly answer = signal<VersionInfo | null>(null);
  /** `null` until the server answered. */
  readonly info = this.answer.asReadonly();
  private readonly ignored = signal(readStored(IGNORED_KEY));

  /** Release to announce: newer, and not ignored in this browser. */
  readonly offered = computed(() => {
    const release = this.info()?.update ?? null;
    return release !== null && release.version !== this.ignored() ? release : null;
  });

  constructor() {
    // The server looks twice a day; the dock may stay open for days (OBS dock).
    const timer = setInterval(() => void this.refresh(), REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    void this.refresh();
    // Asked again on each connection: the server may have restarted, updated or not.
    const live = inject(Live);
    effect(() => {
      if (live.connected()) void this.refresh();
    });
  }

  async refresh(): Promise<void> {
    const info = await this.api.version().catch(() => null);
    if (info !== null) this.answer.set(info);
  }

  ignore(version: string): void {
    this.ignored.set(version);
    writeStored(IGNORED_KEY, version);
  }
}
