import { inject, Injectable, signal } from '@angular/core';
import type { SourceView } from '@texte-distant/shared';
import { Api } from './api';
import { Notices } from './notices';

/** Sources known to the dock, shared by the pages (names, login button, choices). */
@Injectable({ providedIn: 'root' })
export class SourceList {
  private readonly api = inject(Api);
  private readonly notices = inject(Notices);
  readonly list = signal<readonly SourceView[]>([]);

  /** Asks the server again (page opened, Source saved…). */
  async reload(): Promise<void> {
    const sources = await this.notices.attempt(this.api.sources());
    if (sources !== undefined) this.list.set(sources);
  }

  name(sourceId: string): string {
    return this.list().find((s) => s.id === sourceId)?.name ?? sourceId;
  }
}
