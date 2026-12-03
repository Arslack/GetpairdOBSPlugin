import type { SourceState } from '@texte-distant/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProviderError } from '../providers/types.js';
import { DEFAULT_POLLER_OPTIONS, Poller, type PollerOptions } from './poller.js';
import { FakeInstance, snapshot } from './test-helpers.js';

const OPTIONS: PollerOptions = {
  ...DEFAULT_POLLER_OPTIONS,
  activeIntervalMs: 500,
  idleIntervalMs: 5_000,
};

function setup(instance: FakeInstance, options: Partial<PollerOptions> = {}) {
  const states: SourceState[] = [];
  const errors: ProviderError[] = [];
  let snapshots = 0;
  const poller = new Poller(
    instance,
    { ...OPTIONS, ...options },
    {
      onSnapshot: () => snapshots++,
      onState: (state) => states.push(state),
      onError: (error) => errors.push(error),
    },
  );
  return { poller, states, errors, snapshots: () => snapshots };
}

const networkError = () => new ProviderError('NETWORK', 'réseau');

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-10-30T14:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Poller', () => {
  it('polls fast while a round is running', async () => {
    const instance = new FakeInstance([snapshot({ status: 'active' })]);
    const { poller, states } = setup(instance);
    poller.start();
    await vi.advanceTimersByTimeAsync(2_100);
    expect(instance.calls).toBe(5); // t = 0, 0.5, 1, 1.5, 2 s
    expect(states.at(-1)).toMatchObject({ status: 'OK', consecutiveFailures: 0 });
    await poller.stop();
  });

  it('polls slowly between rounds and while the timer is paused', async () => {
    for (const round of [
      { status: 'finished' },
      { status: 'active', timerPausedRemainingSec: 60 },
    ]) {
      const instance = new FakeInstance([snapshot(round)]);
      const { poller } = setup(instance);
      poller.start();
      await vi.advanceTimersByTimeAsync(9_000);
      expect(instance.calls).toBe(2); // t = 0, 5 s
      await poller.stop();
    }
  });

  it('measures the interval from the start of the request', async () => {
    const slow = () =>
      new Promise<ReturnType<typeof snapshot>>((resolve) =>
        setTimeout(() => resolve(snapshot()), 300),
      );
    const instance = new FakeInstance([slow]);
    const { poller } = setup(instance);
    poller.start();
    await vi.advanceTimersByTimeAsync(1_050);
    expect(instance.calls).toBe(3); // t = 0, 0.5, 1 s
    await poller.stop();
  });

  it('never runs two requests at once, even when a request outlasts the interval', async () => {
    const verySlow = () =>
      new Promise<ReturnType<typeof snapshot>>((resolve) =>
        setTimeout(() => resolve(snapshot()), 2_000),
      );
    const instance = new FakeInstance([verySlow]);
    const { poller } = setup(instance);
    poller.start();
    await vi.advanceTimersByTimeAsync(7_000);
    expect(instance.maxConcurrent).toBe(1);
    expect(instance.calls).toBe(4);
    await poller.stop();
  });

  it('backs off on repeated failures, capped at 5 s', async () => {
    const instance = new FakeInstance([networkError()]);
    const { poller } = setup(instance);
    poller.start();
    // Delays: 1 s, 2 s, 4 s, 5 s, 5 s…
    const expected = [
      [999, 1],
      [1, 2],
      [2_000, 3],
      [4_000, 4],
      [5_000, 5],
      [5_000, 6],
    ];
    for (const [advance, calls] of expected) {
      await vi.advanceTimersByTimeAsync(advance ?? 0);
      expect(instance.calls).toBe(calls);
    }
    await poller.stop();
  });

  it('waits as long as Retry-After asks (HTTP 429)', async () => {
    const instance = new FakeInstance([new ProviderError('HTTP_429', 'trop', 30), snapshot()]);
    const { poller } = setup(instance);
    poller.start();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(instance.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(instance.calls).toBe(2);
    await poller.stop();
  });

  it('flags a needed login and slows down to one attempt every 30 s', async () => {
    const instance = new FakeInstance([
      new ProviderError('LOGIN_REDIRECT', 'connexion'),
      snapshot(),
    ]);
    const { poller, states, errors } = setup(instance);
    poller.start();
    await vi.advanceTimersByTimeAsync(10);
    expect(states.at(-1)).toMatchObject({
      needsLogin: true,
      lastError: { code: 'LOGIN_REDIRECT' },
    });
    expect(errors.map((e) => e.code)).toEqual(['LOGIN_REDIRECT']);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(instance.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(states.at(-1)).toMatchObject({ needsLogin: false, status: 'OK' });
    await poller.stop();
  });

  it('goes STARTING → OK → DEGRADED → DOWN → OK', async () => {
    const failures = Array.from({ length: 6 }, networkError);
    const instance = new FakeInstance([snapshot(), ...failures, snapshot()]);
    const { poller } = setup(instance);
    poller.start();
    expect(poller.current.status).toBe('STARTING');
    await vi.advanceTimersByTimeAsync(10);
    expect(poller.current.status).toBe('OK');

    await vi.advanceTimersByTimeAsync(3_500); // failures at 0.5, 1.5, 3.5 s
    expect(poller.current).toMatchObject({ status: 'DEGRADED', consecutiveFailures: 3 });

    await vi.advanceTimersByTimeAsync(7_000); // 10 s without success, refreshed by the ticker
    poller.refresh();
    expect(poller.current.status).toBe('DOWN');

    await vi.advanceTimersByTimeAsync(20_000);
    expect(poller.current).toMatchObject({ status: 'OK', consecutiveFailures: 0 });
    expect(poller.current.lastError?.code).toBe('NETWORK');
    await poller.stop();
  });

  it('is DOWN when it never succeeds', async () => {
    const { poller } = setup(new FakeInstance([networkError()]));
    poller.start();
    await vi.advanceTimersByTimeAsync(10_000);
    poller.refresh();
    expect(poller.current.status).toBe('DOWN');
    await poller.stop();
  });

  it('reports unexpected exceptions as INTERNAL errors', async () => {
    const instance = new FakeInstance([() => Promise.reject(new TypeError('boom'))]);
    const { poller } = setup(instance);
    poller.start();
    await vi.advanceTimersByTimeAsync(10);
    expect(poller.current.lastError).toMatchObject({
      code: 'INTERNAL',
      message: 'Erreur interne : boom',
    });
    await poller.stop();
  });

  it('does not count a failing snapshot listener as a site failure', async () => {
    const instance = new FakeInstance([() => Promise.resolve(snapshot())]);
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const poller = new Poller(instance, OPTIONS, {
      onSnapshot: () => {
        throw new Error('listener bug');
      },
      onState: () => undefined,
    });
    poller.start();
    await vi.advanceTimersByTimeAsync(10);
    expect(poller.current).toMatchObject({ status: 'OK', consecutiveFailures: 0, lastError: null });
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('listener bug'));
    errorLog.mockRestore();
    await poller.stop();
  });

  it('stops cleanly, even in the middle of a wait', async () => {
    const instance = new FakeInstance([snapshot({ status: 'finished' })]);
    const { poller, states } = setup(instance);
    poller.start();
    await vi.advanceTimersByTimeAsync(100);
    await poller.stop();
    expect(states.at(-1)?.status).toBe('STOPPED');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(instance.calls).toBe(1);
  });
});
