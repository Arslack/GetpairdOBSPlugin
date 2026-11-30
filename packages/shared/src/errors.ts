/** Error codes a provider can report; shown in the dock with a French message (PLAN.md §6.2). */
export const PROVIDER_ERROR_CODES = [
  'AUTH_REJECTED',
  'LOGIN_REDIRECT',
  'NOT_JSON',
  'TIMEOUT',
  'NETWORK',
  'PARSE',
  'INVALID_CONFIG',
  'REPLAY_FILE',
] as const;

/** A fixed code, or `HTTP_<status>` for any other unexpected HTTP status. */
export type ProviderErrorCode = (typeof PROVIDER_ERROR_CODES)[number] | `HTTP_${number}`;

/** Serializable form of a provider error, as sent to the docks. */
export interface ProviderErrorInfo {
  code: ProviderErrorCode;
  message: string;
  /** Delay requested by the site (HTTP 429), in seconds. */
  retryAfterSec?: number;
}

export function httpErrorCode(status: number): `HTTP_${number}` {
  return `HTTP_${status}`;
}
