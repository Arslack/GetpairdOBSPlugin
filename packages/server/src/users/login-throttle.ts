/**
 * Limits dock login attempts per client address, so that passwords cannot be guessed at the
 * speed of the network: after `max` attempts in `windowMs` that did not succeed, the address
 * waits until the oldest one leaves the window. An attempt counts as soon as it starts, so
 * parallel requests do not get around the limit; a success clears the address.
 */
export class LoginThrottle {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly max = 5,
    private readonly windowMs = 15 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Milliseconds before `key` may try again; `0`: now. */
  waitMs(key: string): number {
    const recent = this.recent(key);
    return recent.length < this.max ? 0 : (recent[0] ?? 0) + this.windowMs - this.now();
  }

  /** An attempt starts: it counts until `succeeded`. */
  attempt(key: string): void {
    this.attempts.set(key, [...this.recent(key), this.now()]);
  }

  succeeded(key: string): void {
    this.attempts.delete(key);
  }

  /** Attempts of `key` still in the window; older ones are forgotten. */
  private recent(key: string): number[] {
    const since = this.now() - this.windowMs;
    const recent = (this.attempts.get(key) ?? []).filter((t) => t > since);
    if (recent.length === 0) this.attempts.delete(key);
    else this.attempts.set(key, recent);
    return recent;
  }
}
