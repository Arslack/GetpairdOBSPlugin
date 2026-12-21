/** Keys followed at most; beyond, the oldest go (a guesser changing its address each time). */
const MAX_KEYS = 10_000;

/**
 * Limits dock login attempts per key (client address, account name), so that passwords cannot
 * be guessed at the speed of the network: after `max` attempts in `windowMs` that did not
 * succeed, the key waits until the oldest one leaves the window. An attempt counts as soon as
 * it starts, so parallel requests do not get around the limit; a success clears the key.
 */
export class LoginThrottle {
  /** In the order of the last attempt: the first key is the one tried longest ago. */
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
    const recent = [...this.recent(key), this.now()];
    this.attempts.delete(key); // moved to the end: tried last
    this.attempts.set(key, recent);
    for (const oldest of this.attempts.keys()) {
      if (this.attempts.size <= MAX_KEYS) break;
      this.attempts.delete(oldest);
    }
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
