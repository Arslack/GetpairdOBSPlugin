import { describe, expect, it } from 'vitest';
import { CookieJar, parseCookieInput } from './cookies.js';

function expectConfigError(input: string): void {
  expect(() => parseCookieInput(input)).toThrow(
    expect.objectContaining({ name: 'ProviderError', code: 'INVALID_CONFIG' }),
  );
}

describe('parseCookieInput', () => {
  it('treats an empty value as "no cookie"', () => {
    expect(parseCookieInput('').size).toBe(0);
    expect(parseCookieInput('   ').size).toBe(0);
  });

  it('reads the pairs of a Cookie header, values may contain "="', () => {
    expect([...parseCookieInput('XSRF-TOKEN=abc%3D; getpaird_session=x=y==')]).toEqual([
      ['XSRF-TOKEN', 'abc%3D'],
      ['getpaird_session', 'x=y=='],
    ]);
  });

  it('accepts a value pasted with its "Cookie:" header name', () => {
    expect([...parseCookieInput('cookie:  a=1; b=2 ')]).toEqual([
      ['a', '1'],
      ['b', '2'],
    ]);
  });

  it('rejects a Set-Cookie response header', () => {
    expectConfigError('getpaird_session=abc; expires=Thu, 01 Jan 2099 00:00:00 GMT; path=/');
    expectConfigError('a=1; Max-Age=3600');
    expectConfigError('a=1; SameSite=Lax');
  });

  it('rejects a value without any name=value pair', () => {
    expectConfigError('just-some-text');
    expectConfigError('=orphan');
  });
});

describe('CookieJar', () => {
  const now = new Date('2026-10-30T12:00:00Z');

  it('sends the configured cookies', () => {
    const jar = new CookieJar(
      new Map([
        ['a', '1'],
        ['b', '2'],
      ]),
    );
    expect(jar.header()).toBe('a=1; b=2');
    expect(jar.hasConfiguredCookie).toBe(true);
  });

  it('has no header when empty', () => {
    const jar = new CookieJar(new Map());
    expect(jar.header()).toBeUndefined();
    expect(jar.hasConfiguredCookie).toBe(false);
  });

  it('keeps refreshed and new cookies, drops expired ones', () => {
    const jar = new CookieJar(
      new Map([
        ['session', 'old'],
        ['xsrf', 't1'],
        ['gone', 'x'],
      ]),
    );
    jar.update(
      [
        'session=new; Path=/; HttpOnly; SameSite=Lax',
        'extra=1',
        'xsrf=deleted; Max-Age=0',
        'gone=; expires=Thu, 01 Jan 1970 00:00:00 GMT',
        'malformed',
      ],
      now,
    );
    expect(jar.header()).toBe('session=new; extra=1');
  });

  it('ignores an empty or invalid Max-Age instead of deleting the cookie', () => {
    const jar = new CookieJar(new Map([['session', 'old']]));
    jar.update(['session=new; Max-Age=; Path=/', 'other=1; Max-Age=abc'], now);
    expect(jar.header()).toBe('session=new; other=1');
  });

  it('goes back to the configured cookies on reset', () => {
    const jar = new CookieJar(new Map([['session', 'configured']]));
    jar.update(['session=guest', 'other=1'], now);
    jar.reset();
    expect(jar.header()).toBe('session=configured');
  });
});
