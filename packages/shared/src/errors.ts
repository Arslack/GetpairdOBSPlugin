/**
 * Error codes a provider can report; shown in the dock with a localized message (PLAN.md §6.2).
 * `HTTP_<status>` covers any other unexpected HTTP status (`HTTP_429` carries `retryAfterSec`).
 */
export const PROVIDER_ERROR_CODES = [
  'AUTH_REJECTED',
  'LOGIN_REDIRECT',
  'NOT_JSON',
  'TIMEOUT',
  'NETWORK',
  'PARSE',
  'INVALID_CONFIG',
  'REPLAY_FILE',
  'INTERNAL',
] as const;

export type ProviderErrorCode = (typeof PROVIDER_ERROR_CODES)[number] | `HTTP_${number}`;

/** Errors meaning the site wants a (new) login: the cookie must be renewed. */
export function isLoginError(code: ProviderErrorCode): boolean {
  return code === 'AUTH_REJECTED' || code === 'LOGIN_REDIRECT';
}

/** Serializable form of a provider error, as sent to the docks. */
export interface ProviderErrorInfo {
  code: ProviderErrorCode;
  message: string;
  /** Delay requested by the site (HTTP 429), in seconds. */
  retryAfterSec?: number;
}
