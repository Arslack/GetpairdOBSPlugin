import { describe, expect, it } from 'vitest';
import { LoginThrottle } from './login-throttle.js';

describe('LoginThrottle', () => {
  it('makes an address wait after too many attempts, until the oldest one is old enough', () => {
    let now = 0;
    const throttle = new LoginThrottle(3, 1000, () => now);
    for (const at of [0, 100, 200]) {
      now = at;
      expect(throttle.waitMs('a')).toBe(0);
      throttle.attempt('a');
    }
    now = 300;
    expect(throttle.waitMs('a')).toBe(700);
    expect(throttle.waitMs('b')).toBe(0);
    now = 1000;
    expect(throttle.waitMs('a')).toBe(0);
  });

  it('keeps only the most recent keys', () => {
    const throttle = new LoginThrottle(1, 1000, () => 0);
    throttle.attempt('first');
    for (let i = 0; i < 10_000; i++) throttle.attempt(`k${i}`);
    expect(throttle.waitMs('first')).toBe(0);
    expect(throttle.waitMs('k9999')).toBe(1000);
  });

  it('forgets the attempts of an address that logs in', () => {
    const throttle = new LoginThrottle(2, 1000, () => 0);
    throttle.attempt('a');
    throttle.attempt('a');
    expect(throttle.waitMs('a')).toBeGreaterThan(0);
    throttle.succeeded('a');
    expect(throttle.waitMs('a')).toBe(0);
  });
});
