import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { ReleaseInfo } from '@texte-distant/shared';
import { Api } from './api';
import { readStored, writeStored } from './storage';

const IGNORED_KEY = 'td.ignoredUpdate';
const REFRESH_MS = 60 * 60 * 1000;

/** Newer release of the server found on GitHub by the server (`GET /api/version`). */
@Injectable({ providedIn: 'root' })
export class Updates {
  private readonly api = inject(Api);
  private readonly found = signal<ReleaseInfo | null>(null);
  private readonly ignored = signal(readStored(IGNORED_KEY));

  /** Release to announce: newer, and not ignored in this browser. */
  readonly offered = computed(() => {
    const release = this.found();
    return release !== null && release.version !== this.ignored() ? release : null;
  });

  constructor() {
    // The server looks twice a day; the dock may stay open for days (OBS dock).
    const timer = setInterval(() => void this.refresh(), REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    void this.refresh();
  }

  async refresh(): Promise<void> {
    const info = await this.api.version().catch(() => null);
    if (info !== null) this.found.set(info.update ?? null);
  }

  ignore(version: string): void {
    this.ignored.set(version);
    writeStored(IGNORED_KEY, version);
  }
}
