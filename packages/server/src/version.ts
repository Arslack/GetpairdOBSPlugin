import { readFileSync } from 'node:fs';
import { PROTOCOL_VERSION } from '@texte-distant/shared';

export interface VersionInfo {
  version: string;
  protocolVersion: number;
}

/** Payload of `GET /api/version` (PLAN.md §13.1). */
export function getVersionInfo(version: string): VersionInfo {
  return { version, protocolVersion: PROTOCOL_VERSION };
}

/** Version of this package (`package.json` sits one folder above both `src/` and `dist/`). */
export const SERVER_VERSION: string = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;
