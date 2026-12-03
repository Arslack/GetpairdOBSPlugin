import { Injectable, signal, type OnDestroy } from '@angular/core';

/** Current time, ticking every second (ages such as "3 s ago"). */
@Injectable({ providedIn: 'root' })
export class Clock implements OnDestroy {
  readonly now = signal(Date.now());
  private readonly timer = setInterval(() => this.now.set(Date.now()), 1000);

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }
}
