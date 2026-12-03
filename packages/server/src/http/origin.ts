import { isIP } from 'node:net';
import { hostname } from 'node:os';
import { msg } from '@texte-distant/shared';
import type { FastifyInstance } from 'fastify';
import { ApiError } from './errors.js';

/**
 * Refuses what a web page of another site could send through the browser of the server PC
 * (the WebSocket and simple `POST`s escape CORS): an `Origin` other than the server itself,
 * or a `Host` that is not one of its names (DNS rebinding). OBS and `curl` send no `Origin`.
 */
export function registerOriginCheck(app: FastifyInstance, allowedHosts: readonly string[]): void {
  const names = new Set(['localhost', ...ownNames(), ...allowedHosts]);
  app.addHook('onRequest', async (request) => {
    const host = request.headers.host ?? '';
    const name = hostName(host);
    if (isIP(name) === 0 && !names.has(name)) {
      throw new ApiError(403, 'FORBIDDEN_HOST', msg.api.forbiddenHost(name));
    }
    const origin = request.headers.origin;
    if (origin !== undefined && originHost(origin) !== host.toLowerCase()) {
      throw new ApiError(403, 'FORBIDDEN_ORIGIN', msg.api.forbiddenOrigin);
    }
  });
}

/** `Host` without its port, brackets of an IPv6 address removed. */
export function hostName(host: string): string {
  const name = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.split(':')[0];
  return (name ?? '').toLowerCase();
}

function originHost(origin: string): string | null {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return null; // `null` origin (sandboxed page, file)…
  }
}

function ownNames(): string[] {
  const name = hostname().toLowerCase();
  return [name, `${name}.local`];
}
