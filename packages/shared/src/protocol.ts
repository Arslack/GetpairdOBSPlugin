import * as z from 'zod';
import type { FieldInfo, FieldValue, StationPrompt } from './fields.js';
import { LANGUAGES } from './i18n/index.js';
import type { BrowserLoginOutcome, SourceState } from './sources.js';
import type { Station } from './stations.js';
import type { SessionInfo } from './users.js';

/**
 * WebSocket protocol (`/ws`) between the server, the docks and the OBS plugin (PLAN.md §13.2,
 * docs/PROTOCOL.md). Every message is a JSON object with a `type`.
 */

export const CLIENT_ROLES = ['plugin', 'dock'] as const;
export type ClientRole = (typeof CLIENT_ROLES)[number];

/** Seconds between two server pings; a client silent for two intervals is closed. */
export const PING_INTERVAL_SEC = 10;

/**
 * First message of a client.
 * - `plugin`: `stationId` and the station `token` are required; `subscribe` limits the fields sent;
 *   `language` chooses the language of the field labels (`catalog`), the server's by default.
 * - `dock`: `token` is the session given by `POST /api/login` when a dock password is set;
 *   `stationId` (optional) selects the station whose values, prompts and slots are sent.
 */
export const helloMessageSchema = z.object({
  type: z.literal('hello'),
  role: z.enum(CLIENT_ROLES),
  protocolVersion: z.number().int(),
  stationId: z.string().min(1).optional(),
  token: z.string().optional(),
  subscribe: z.union([z.literal('all'), z.array(z.string().min(1))]).default('all'),
  language: z.enum(LANGUAGES).optional(),
});
export type HelloMessage = z.output<typeof helloMessageSchema>;

export const clientMessageSchema = z.discriminatedUnion('type', [
  helloMessageSchema,
  z.object({ type: z.literal('ping') }),
  z.object({ type: z.literal('pong') }),
]);
export type ClientMessage = z.input<typeof clientMessageSchema>;

/** Error codes and the WebSocket close code sent with them (4000 + HTTP-like status). */
export const PROTOCOL_ERRORS = {
  /** Not JSON, unknown `type` or invalid fields (only closes a connection not yet welcomed). */
  BAD_MESSAGE: 4400,
  /** Another message than `hello` before the welcome. */
  HELLO_REQUIRED: 4400,
  /** Wrong station token or dock session. */
  AUTH_FAILED: 4401,
  /** Docks only: accounts were just created, a dock without a session must log in. */
  AUTH_REQUIRED: 4403,
  /** Unknown station, or station removed while connected. */
  STATION_NOT_FOUND: 4404,
  /** The station token was regenerated: the plugin must use the new one. */
  TOKEN_CHANGED: 4409,
  /** `protocolVersion` differs from the server's: update the plugin or the server. */
  PROTOCOL_VERSION: 4426,
} as const;
export type ProtocolErrorCode = keyof typeof PROTOCOL_ERRORS;

export type ServerMessage =
  | { type: 'welcome'; serverVersion: string; protocolVersion: number }
  | { type: 'error'; code: ProtocolErrorCode; message: string }
  /** Docks only: rights of the session, after `welcome` and whenever the accounts change. */
  | { type: 'account'; account: SessionInfo }
  | { type: 'ping' }
  | { type: 'pong' }
  /** Full state of the station at connection (only the subscribed fields for a plugin). */
  | {
      type: 'snapshot';
      stationId: string;
      values: Record<string, FieldValue>;
      /** Docks only. */
      prompts?: StationPrompt[];
      slots?: SlotStatusMessage[];
      /** Values read from the site (dock "API" column). */
      apiValues?: Record<string, string | null>;
    }
  /** Only the values that changed. */
  | { type: 'values'; stationId: string; values: Record<string, FieldValue> }
  /** Plugins only: fields of the station, after the snapshot and again when they change. */
  | { type: 'catalog'; stationId: string; fields: FieldInfo[] }
  // Docks only from here.
  | { type: 'sourceStatus'; sourceId: string; state: SourceState }
  | { type: 'prompt'; stationId: string; prompt: StationPrompt }
  /** Site values that changed (`null`: none). */
  | { type: 'apiValues'; stationId: string; values: Record<string, string | null> }
  | { type: 'promptClosed'; stationId: string; prompt: StationPrompt }
  | { type: 'slots'; stationId: string; slots: SlotStatusMessage[] }
  | { type: 'stations'; stations: readonly Station[] }
  | { type: 'login'; sourceId: string; result: BrowserLoginOutcome };

/** Where a slot stands in the current round. */
export interface SlotStatusMessage {
  slotId: string;
  /** Pairing followed (kept while the target is missing from the round). */
  pairingId: string | null;
  /** The target exists in the current round. */
  found: boolean;
  /** New round with `onNewRound: prompt`: values frozen until a table is chosen. */
  awaitingChoice: boolean;
}
