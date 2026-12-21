/**
 * Version of the WebSocket protocol spoken between the server, the docks and the OBS plugin.
 * Bump it on any breaking change to the messages described in docs/PROTOCOL.md.
 */
export const PROTOCOL_VERSION = 1;

export * from './api.js';
export * from './errors.js';
export * from './fields.js';
export * from './i18n/en.js';
export * from './i18n/fr.js';
export * from './i18n/index.js';
export * from './models.js';
export * from './profiles.js';
export * from './protocol.js';
export * from './sources.js';
export * from './stations.js';
export * from './timer.js';
export * from './users.js';
