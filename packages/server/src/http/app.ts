import websocket from '@fastify/websocket';
import type { GameProfile } from '@texte-distant/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import type { SourceManager } from '../sources/source-manager.js';
import type { StationManager } from '../stations/station-manager.js';
import { registerApi } from './api.js';
import type { DockAuth } from './dock-auth.js';
import { registerErrorHandling } from './errors.js';
import { WsHub } from './ws-hub.js';

export interface AppDeps {
  sources: SourceManager;
  stations: StationManager;
  profiles: readonly GameProfile[];
  auth: DockAuth;
  version: string;
  pingIntervalMs?: number;
}

/**
 * HTTP server: REST API under `/api`, WebSocket on `/ws` (PLAN.md §13). The managers are
 * started and stopped by the caller; closing the app only closes the connections.
 */
export async function buildApp(deps: AppDeps): Promise<{ app: FastifyInstance; hub: WsHub }> {
  // No Fastify logger: requests may carry the dock session or a station token.
  const app = Fastify({ logger: false });
  const hub = new WsHub(deps);

  await app.register(websocket);
  registerErrorHandling(app);
  registerApi(app, deps);
  app.get('/ws', { websocket: true }, (socket) => hub.attach(socket));

  hub.start();
  app.addHook('onClose', async () => hub.stop());
  return { app, hub };
}
