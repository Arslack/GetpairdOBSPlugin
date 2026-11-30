import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Absolute path of a file in the repository's `fixtures/getpaird/` folder. */
export function fixturePath(name: string): string {
  return fileURLToPath(new URL(`../../../../../fixtures/getpaird/${name}`, import.meta.url));
}

/** Fresh, mutable copy of a fixture, to derive variants in tests. */
export function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(fixturePath(name), 'utf8')) as Record<string, unknown>;
}

export interface RecordedRequest {
  url: string;
  headers: Headers;
  redirect: RequestInit['redirect'];
}

type FakeReply = Response | ((request: RecordedRequest) => Response | Promise<Response>);

/** `fetch` stand-in answering with the given replies, in order, and recording each request. */
export function fakeFetch(...replies: FakeReply[]): {
  fetch: typeof globalThis.fetch;
  requests: RecordedRequest[];
} {
  const requests: RecordedRequest[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const request: RecordedRequest = {
      url,
      headers: new Headers(init?.headers),
      redirect: init?.redirect,
    };
    requests.push(request);
    const reply = replies.shift();
    if (reply === undefined) throw new Error(`Unexpected request to ${url}`);
    return typeof reply === 'function' ? reply(request) : reply;
  };
  return { fetch, requests };
}

export function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}
