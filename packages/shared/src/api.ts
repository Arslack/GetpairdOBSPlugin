import type { FieldConfig, FieldInfo, FieldValue, StationPrompt } from './fields.js';
import type { FeaturedSlot } from './models.js';
import type { GameProfile } from './profiles.js';
import type { SlotStatusMessage } from './protocol.js';
import type { Source, SourceState } from './sources.js';
import type { Station } from './stations.js';

/** Answers of the REST API (docs/PROTOCOL.md §2), shared by the server and the dock. */

/** `GET /api/version`. */
export interface VersionInfo {
  version: string;
  protocolVersion: number;
  /** Newer release found on GitHub; `null`: none, or not checked (yet). */
  update: ReleaseInfo | null;
}

/** A release of the project on GitHub. */
export interface ReleaseInfo {
  /** `1.2.0` (tag without its `v`). */
  version: string;
  /** Page of the release, with its downloads. */
  url: string;
}

/** `GET`/`PUT /api/settings/server`: settings of the server kept in `server.env`. */
export interface ServerSettingsView {
  /** Port the server listens on now. */
  port: number;
  /** Port written in `server.env`, used at the next start; `null`: none. */
  savedPort: number | null;
  /** Path of `server.env`. */
  file: string;
  /** `TEXTE_DISTANT_PORT` is set in the environment: it wins over the file. */
  portFromEnvironment: boolean;
}

/** Body of every error answer. */
export interface ApiErrorBody {
  error: { code: string; message: string };
}

/** Shown instead of a stored secret; sent back unchanged, it means "keep the stored one". */
export const SECRET_MASK = '••••';

/** A Source as the API shows it: secrets masked (`SECRET_MASK` when stored, `''` otherwise). */
export interface SourceView extends Source {
  secrets: Record<string, string>;
  state: SourceState | null;
  /** A browser login window can be opened ("Se connecter"). */
  canLogin: boolean;
}

/** `POST /api/sources/:id/test`. */
export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

/** A table of the current round, for the choice of a slot target. */
export interface TableInfo {
  pairingId: string;
  table: string | null;
  p1: string;
  p2: string | null;
  bye: boolean;
  /** Featured slot showing this match, if any. */
  featured: FeaturedSlot | null;
}

/** `POST /api/stations`: the token is only given here and by `POST …/token`. */
export interface CreatedStation {
  station: Station;
  token: string;
}

/** `GET /api/stations/:id/state`. */
export interface StationLiveState {
  slots: SlotStatusMessage[];
  prompts: StationPrompt[];
}

/** A field of the catalogue with its displayed value, the site's value and its settings. */
export interface FieldDetail extends FieldInfo {
  value: FieldValue | null;
  /** Value read from the site (`null`: none, or no answer yet). */
  apiValue: string | null;
  config: FieldConfig;
}

/** A game profile with its name in the asked language. */
export type ProfileView = GameProfile & { name: string };
