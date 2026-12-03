import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import { msg } from '@texte-distant/shared';
import type { FastifyInstance } from 'fastify';
import { NOT_FOUND } from '../util.js';
import { errorBody } from './errors.js';

/** Build of the Angular dock (`packages/dock/dist/browser`), from `src/http` or `dist/http`. */
export const DEFAULT_DOCK_DIR = fileURLToPath(
  new URL('../../../dock/dist/browser/', import.meta.url),
);

/**
 * Serves the dock on `/dock/` (PLAN.md §15): its files, and `index.html` for the other
 * addresses under `/dock/` (pages of the Angular router). Files are looked up when asked, so a
 * new build is served without a restart. `/` leads to the dock. A missing build is answered
 * with a message telling how to make it.
 */
export async function registerDock(app: FastifyInstance, dir: string): Promise<void> {
  app.get('/', (_request, reply) => reply.redirect('/dock/'));
  app.get('/dock', (_request, reply) => reply.redirect('/dock/'));
  const index = path.join(dir, 'index.html');
  await app.register(
    async (dock) => {
      await dock.register(fastifyStatic, { root: dir });
      dock.setNotFoundHandler((request, reply) => {
        // Checked on each request: a build made while the server runs is served at once.
        if (!existsSync(index)) {
          return reply
            .code(503)
            .type('text/plain; charset=utf-8')
            .send(msg.server.dockMissing(dir));
        }
        // A missing file (`.js`…) is an error; an address without extension is a page.
        if (path.extname(request.url.split('?')[0] ?? '') !== '') {
          return reply.code(404).send(errorBody(NOT_FOUND, msg.api.notFound));
        }
        return reply.header('cache-control', 'no-cache').sendFile('index.html');
      });
    },
    { prefix: '/dock' },
  );
}
