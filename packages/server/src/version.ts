import { PROTOCOL_VERSION } from '@texte-distant/shared';

export interface VersionInfo {
  version: string;
  protocolVersion: number;
}

/** Payload of `GET /api/version` (PLAN.md §13.1). */
export function getVersionInfo(version: string): VersionInfo {
  return { version, protocolVersion: PROTOCOL_VERSION };
}
