import { PROTOCOL_VERSION, type ReleaseInfo, type VersionInfo } from '@texte-distant/shared';

/** Payload of `GET /api/version` (PLAN.md §13.1). */
export function getVersionInfo(version: string, update: ReleaseInfo | null = null): VersionInfo {
  return { version, protocolVersion: PROTOCOL_VERSION, update };
}
