import { describe, expect, it } from 'vitest';
import { isLoginError } from './errors.js';
import { computeRoundTimer, formatDuration, isRoundRunning } from './timer.js';

const NOW = new Date('2026-10-30T14:00:00Z');
const running = (timerEndsAt: string | null) => ({ timerEndsAt, timerPausedRemainingSec: null });

describe('isRoundRunning', () => {
  it.each([
    ['active', null, true],
    ['active', 120, false],
    ['finished', null, false],
    ['', null, false],
  ] as const)('status %j, paused %j → %j', (status, timerPausedRemainingSec, expected) => {
    expect(isRoundRunning({ status, timerPausedRemainingSec })).toBe(expected);
  });
});

describe('isLoginError', () => {
  it('flags only the errors that need a new login', () => {
    expect(isLoginError('AUTH_REJECTED')).toBe(true);
    expect(isLoginError('LOGIN_REDIRECT')).toBe(true);
    expect(isLoginError('NETWORK')).toBe(false);
    expect(isLoginError('HTTP_401')).toBe(false);
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '00:00'],
    [5, '00:05'],
    [65, '01:05'],
    [3599, '59:59'],
    [3600, '60:00'],
    [6000, '100:00'],
    [-12, '00:00'],
    [59.9, '00:59'],
  ])('%d s → %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe('computeRoundTimer', () => {
  it('counts down to the end of the round', () => {
    expect(computeRoundTimer(running('2026-10-30T14:07:48+00:00'), NOW)).toEqual({
      remainingSec: 468,
      text: '07:48',
      paused: false,
    });
  });

  it('rounds partial seconds up, so 00:00 only shows at the end', () => {
    expect(computeRoundTimer(running('2026-10-30T14:00:00.400Z'), NOW).text).toBe('00:01');
  });

  it('shows more than 59 minutes', () => {
    expect(computeRoundTimer(running('2026-10-30T15:15:00Z'), NOW).text).toBe('75:00');
  });

  it('stops at 00:00 once the time is over', () => {
    expect(computeRoundTimer(running('2026-10-30T13:00:00Z'), NOW)).toEqual({
      remainingSec: 0,
      text: '00:00',
      paused: false,
    });
  });

  it('freezes the remaining time while paused', () => {
    const paused = { timerEndsAt: '2026-10-30T13:00:00Z', timerPausedRemainingSec: 754.6 };
    expect(computeRoundTimer(paused, NOW)).toEqual({
      remainingSec: 754,
      text: '12:34',
      paused: true,
    });
  });

  it.each([null, 'not a date'])('is empty without a usable end time (%j)', (endsAt) => {
    expect(computeRoundTimer(running(endsAt), NOW)).toEqual({
      remainingSec: null,
      text: '',
      paused: false,
    });
  });
});
