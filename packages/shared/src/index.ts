/**
 * Version of the WebSocket protocol spoken between the server, the docks and the OBS plugin.
 * Bump it on any breaking change to the messages described in docs/PROTOCOL.md.
 */
export const PROTOCOL_VERSION = 1;

export * from './errors.js';
export * from './i18n/fr.js';
export * from './models.js';
export * from './sources.js';
export * from './timer.js';
