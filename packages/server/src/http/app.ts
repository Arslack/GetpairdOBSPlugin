import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { appFiles } from '../app-files.js';
import { registerApi, type ApiDeps } from './api.js';
import { registerDock } from './dock-files.js';
import { registerErrorHandling } from './errors.js';
import { registerOriginCheck } from './origin.js';
import { WsHub } from './ws-hub.js';

export type AppDeps = ApiDeps & {
  /** Extra server names accepted in `Host` (`TEXTE_DISTANT_ALLOWED_HOSTS`). */
  allowedHosts?: readonly string[];
  /** Folder of the dock build; `null`: not served (tests). */
  dockDir?: string | null;
  pingIntervalMs?: number;
};

/**
 * HTTP server: REST API under `/api`, WebSocket on `/ws` (PLAN.md §13). The managers are
 * started and stopped by the caller; closing the app only closes the connections.
 */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  // No Fastify logger: requests may carry the dock session or a station token.
  const app = Fastify({ logger: false });
  const hub = new WsHub(deps);

  await app.register(websocket);
  registerErrorHandling(app);
  registerOriginCheck(app, deps.allowedHosts ?? []);
  registerApi(app, deps);
  app.get('/ws', { websocket: true }, (socket) => hub.attach(socket));
  if (deps.dockDir !== null) await registerDock(app, deps.dockDir ?? appFiles().dockDir);

  hub.start();
  app.addHook('onClose', async () => hub.stop());
  return app;
}
