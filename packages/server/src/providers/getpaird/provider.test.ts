import { describe, expect, it } from 'vitest';
import { ProviderError } from '../types.js';
import {
  GetpairdInstance,
  getpairdConfigSchema,
  parseRetryAfter,
  type GetpairdConfig,
} from './provider.js';
import { fakeFetch, fixturePath, jsonResponse, loadFixture } from './test-helpers.js';

const URL_DATA = 'https://getpaird.io/overlay/test-token/data';
const NOW = new Date('2026-10-30T13:40:00Z');

function liveConfig(cookie = ''): GetpairdConfig {
  return getpairdConfigSchema.parse({ url: URL_DATA, cookie });
}

function live(fetch: typeof globalThis.fetch, cookie = '', timeoutMs?: number): GetpairdInstance {
  return new GetpairdInstance(liveConfig(cookie), { fetch, now: () => NOW }, { timeoutMs });
}

async function fetchError(instance: GetpairdInstance): Promise<ProviderError> {
  try {
    await instance.fetch(new AbortController().signal);
  } catch (error) {
    expect(error).toBeInstanceOf(ProviderError);
    return error as ProviderError;
  }
  throw new Error('fetch should have failed');
}

const signal = () => new AbortController().signal;

describe('getpairdConfigSchema', () => {
  it('defaults to live mode without cookie', () => {
    expect(getpairdConfigSchema.parse({ url: URL_DATA })).toEqual({
      mode: 'live',
      url: URL_DATA,
      cookie: '',
      replayFile: '',
    });
  });

  it.each([
    [{}, "Renseignez l'URL de l'overlay getpaird."],
    [{ url: 'getpaird.io/overlay/x/data' }, 'URL invalide'],
    [{ url: 'ftp://getpaird.io/x' }, 'URL invalide'],
    [{ mode: 'replay' }, 'Renseignez le fichier JSON à rejouer.'],
  ])('rejects %j with a French message', (input, message) => {
    const result = getpairdConfigSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain(message);
  });
});

describe('GetpairdInstance — live mode', () => {
  it('requests JSON, sends the cookie and normalizes the response', async () => {
    const { fetch, requests } = fakeFetch(jsonResponse(loadFixture('round-active-life.json')));
    const snapshot = await live(fetch, 'Cookie: session=abc').fetch(signal());

    expect(snapshot.tournament.name).toBe('Tournoi test DC - #1');
    expect(snapshot.fetchedAt).toBe(NOW.toISOString());
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe(URL_DATA);
    expect(requests[0]?.headers.get('accept')).toBe('application/json');
    expect(requests[0]?.headers.get('cookie')).toBe('session=abc');
    expect(requests[0]?.redirect).toBe('manual');
  });

  it('sends no Cookie header without a cookie', async () => {
    const { fetch, requests } = fakeFetch(jsonResponse({}));
    await live(fetch).fetch(signal());
    expect(requests[0]?.headers.has('cookie')).toBe(false);
  });

  it('decodes UTF-8 even when the charset says otherwise, and ignores a BOM', async () => {
    const body = new TextEncoder().encode('﻿{"tournament":{"name":"Fête à Hélène"}}');
    const { fetch } = fakeFetch(
      new Response(body, { headers: { 'content-type': 'application/json; charset=iso-8859-1' } }),
    );
    expect((await live(fetch).fetch(signal())).tournament.name).toBe('Fête à Hélène');
  });

  it('keeps the cookies refreshed by getpaird for the next request', async () => {
    const refreshed = jsonResponse({});
    refreshed.headers.append('set-cookie', 'session=refreshed; Path=/; HttpOnly');
    const { fetch, requests } = fakeFetch(refreshed, jsonResponse({}));
    const instance = live(fetch, 'session=initial');
    await instance.fetch(signal());
    await instance.fetch(signal());
    expect(requests[1]?.headers.get('cookie')).toBe('session=refreshed');
  });

  it('follows ordinary redirects on the same host', async () => {
    const { fetch, requests } = fakeFetch(
      new Response(null, { status: 302, headers: { location: '/overlay/test-token/data?v=2' } }),
      jsonResponse({ tournament: { name: 'Redirigé' } }),
    );
    const snapshot = await live(fetch, 'session=abc').fetch(signal());
    expect(snapshot.tournament.name).toBe('Redirigé');
    expect(requests[1]?.url).toBe('https://getpaird.io/overlay/test-token/data?v=2');
    expect(requests[1]?.headers.get('cookie')).toBe('session=abc');
  });

  it('never sends the cookie to another host', async () => {
    const { fetch, requests } = fakeFetch(
      new Response(null, { status: 302, headers: { location: 'https://cdn.example.com/data' } }),
      jsonResponse({}),
    );
    await live(fetch, 'session=abc').fetch(signal());
    expect(requests[1]?.headers.has('cookie')).toBe(false);
  });

  it('never sends the cookie over plain HTTP, even on the same host', async () => {
    const { fetch, requests } = fakeFetch(
      new Response(null, {
        status: 301,
        headers: { location: 'http://getpaird.io/overlay/test-token/data' },
      }),
      jsonResponse({}),
    );
    await live(fetch, 'session=abc').fetch(signal());
    expect(requests[1]?.url).toBe('http://getpaird.io/overlay/test-token/data');
    expect(requests[1]?.headers.has('cookie')).toBe(false);
  });

  it('only treats a whole "/login" path segment as the login page', async () => {
    const { fetch, requests } = fakeFetch(
      new Response(null, { status: 302, headers: { location: '/login-help/data' } }),
      jsonResponse({ tournament: { name: 'OK' } }),
    );
    expect((await live(fetch).fetch(signal())).tournament.name).toBe('OK');
    expect(requests[1]?.url).toBe('https://getpaird.io/login-help/data');
  });

  it.each([
    ['a redirect', 302, { location: '/overlay/test-token/data?v=2' }],
    ['an error', 403, {}],
  ])('releases the body of %s it does not read', async (_label, status, headers) => {
    let cancelled = false;
    const body = new ReadableStream({
      cancel() {
        cancelled = true;
      },
    });
    const { fetch } = fakeFetch(new Response(body, { status, headers }), jsonResponse({}));
    await live(fetch)
      .fetch(signal())
      .catch(() => undefined);
    expect(cancelled).toBe(true);
  });

  it('reports LOGIN_REDIRECT and resets the jar when redirected to the login page', async () => {
    const toLogin = new Response(null, { status: 302, headers: { location: '/login' } });
    toLogin.headers.append('set-cookie', 'session=guest');
    const { fetch, requests } = fakeFetch(toLogin, jsonResponse({}));
    const instance = live(fetch, 'session=mine');

    const error = await fetchError(instance);
    expect(error.code).toBe('LOGIN_REDIRECT');
    expect(error.message).toContain('le cookie a expiré');

    await instance.fetch(signal());
    expect(requests[1]?.headers.get('cookie')).toBe('session=mine');
  });

  it('explains LOGIN_REDIRECT differently without a cookie', async () => {
    const { fetch } = fakeFetch(
      new Response(null, { status: 302, headers: { location: '/login' } }),
    );
    const error = await fetchError(live(fetch));
    expect(error.message).toContain('Accès impossible : getpaird redirige');
  });

  it.each([401, 403])('reports AUTH_REJECTED on HTTP %i', async (status) => {
    const { fetch } = fakeFetch(new Response('denied', { status }));
    const error = await fetchError(live(fetch, 'session=old'));
    expect(error.code).toBe('AUTH_REJECTED');
    expect(error.message).toContain(String(status));
  });

  it('reports HTTP_429 with the delay requested by Retry-After', async () => {
    const { fetch } = fakeFetch(
      new Response('slow down', { status: 429, headers: { 'retry-after': '30' } }),
    );
    const error = await fetchError(live(fetch));
    expect(error.code).toBe('HTTP_429');
    expect(error.retryAfterSec).toBe(30);
    expect(error.toInfo()).toEqual({ code: 'HTTP_429', message: error.message, retryAfterSec: 30 });
  });

  it('reports HTTP_<status> for other errors', async () => {
    const { fetch } = fakeFetch(new Response('oops', { status: 503 }));
    const error = await fetchError(live(fetch));
    expect(error.code).toBe('HTTP_503');
    expect(error.toInfo()).toEqual({ code: 'HTTP_503', message: error.message });
  });

  it('reports NOT_JSON for an HTML page', async () => {
    const { fetch } = fakeFetch(
      new Response('<!doctype html><title>getpaird</title>', {
        headers: { 'content-type': 'text/html' },
      }),
    );
    const error = await fetchError(live(fetch));
    expect(error.code).toBe('NOT_JSON');
    expect(error.message).toContain('text/html');
  });

  it('reports PARSE for broken JSON', async () => {
    const { fetch } = fakeFetch(new Response('{"tournament": '));
    expect((await fetchError(live(fetch))).code).toBe('PARSE');
  });

  it('reports NETWORK when the site cannot be reached', async () => {
    const fetch: typeof globalThis.fetch = () => Promise.reject(new TypeError('fetch failed'));
    const error = await fetchError(live(fetch));
    expect(error.code).toBe('NETWORK');
    expect(error.cause).toBeInstanceOf(TypeError);
  });

  it('reports NETWORK after too many redirects', async () => {
    const loop = () => new Response(null, { status: 302, headers: { location: '/elsewhere' } });
    const { fetch } = fakeFetch(loop, loop, loop, loop, loop, loop, loop);
    expect((await fetchError(live(fetch))).code).toBe('NETWORK');
  });

  it('reports TIMEOUT when getpaird does not answer in time', async () => {
    const hanging: typeof globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    const error = await fetchError(live(hanging, '', 20));
    expect(error.code).toBe('TIMEOUT');
  });

  it('rethrows the abort reason when the caller cancels', async () => {
    const hanging: typeof globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    const controller = new AbortController();
    const pending = live(hanging).fetch(controller.signal);
    const reason = new Error('source stopped');
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
  });

  it('rejects an invalid cookie as soon as the instance is created', () => {
    expect(() => live(fakeFetch().fetch, 'a=1; path=/')).toThrow(ProviderError);
  });

  it('tests the connection with a French summary', async () => {
    const { fetch } = fakeFetch(
      jsonResponse(loadFixture('round-active-life.json')),
      new Response('denied', { status: 403 }),
    );
    const instance = live(fetch);
    expect(await instance.testConnection()).toEqual({
      ok: true,
      message: 'Connexion réussie : « Tournoi test DC - #1 », Round 2.',
    });
    const failed = await instance.testConnection();
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain("getpaird a refusé l'accès (403)");
  });
});

describe('GetpairdInstance — replay mode', () => {
  function replay(file: string, readFile?: (path: string) => Promise<string>): GetpairdInstance {
    const config = getpairdConfigSchema.parse({ mode: 'replay', replayFile: file });
    return new GetpairdInstance(config, { now: () => NOW, ...(readFile ? { readFile } : {}) });
  }

  it('reads a saved getpaird response without any request', async () => {
    const snapshot = await replay(fixturePath('round-active-life.json')).fetch(signal());
    expect(snapshot.featured[2]).toBe('196516');
    expect(snapshot.pairings).toHaveLength(8);
  });

  it('re-reads the file on every fetch', async () => {
    const contents = ['﻿{"round":{"round_number":1}}', '{"round":{"round_number":2}}'];
    const instance = replay('replay.json', () => Promise.resolve(contents.shift() ?? '{}'));
    expect((await instance.fetch(signal())).round.number).toBe(1);
    expect((await instance.fetch(signal())).round.number).toBe(2);
  });

  it('reports REPLAY_FILE when the file is missing', async () => {
    const error = await fetchError(replay(fixturePath('does-not-exist.json')));
    expect(error.code).toBe('REPLAY_FILE');
    expect(error.message).toContain('does-not-exist.json');
  });

  it('reports PARSE for a file that is not JSON', async () => {
    const error = await fetchError(replay('bad.json', () => Promise.resolve('not json')));
    expect(error.code).toBe('PARSE');
  });
});

describe('parseRetryAfter', () => {
  it.each([
    [null, 10],
    ['', 10],
    ['5', 5],
    ['2.2', 3],
    ['0', 10],
    ['nonsense', 10],
    ['Fri, 30 Oct 2026 13:41:00 GMT', 60],
    ['Fri, 30 Oct 2026 13:00:00 GMT', 1],
  ])('%j → %i s', (value, expected) => {
    expect(parseRetryAfter(value, NOW)).toBe(expected);
  });
});
