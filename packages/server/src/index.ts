import { getVersionInfo } from './version.js';

// Placeholder entry point: the Fastify server arrives in milestone M4.
const info = getVersionInfo('0.0.0');
console.log(`Texte distant server ${info.version} (protocol v${info.protocolVersion})`);
