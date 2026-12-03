import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import type {
  ApiErrorBody,
  ConnectionTestResult,
  CreatedStation,
  FieldConfigPatch,
  FieldDetail,
  ProfileView,
  SlotTarget,
  SourceView,
  Station,
  StationLiveState,
  StationTemplates,
  TableInfo,
  VersionInfo,
} from '@texte-distant/shared';
import { I18n } from './i18n';
import { Session } from './session';

/** Refused request: `message` is ready to show (in the server language). */
export class ApiFailure extends Error {
  override readonly name = 'ApiFailure';

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface SourceInput {
  name: string;
  providerId?: string;
  config: Record<string, unknown>;
  enabled?: boolean;
  polling?: { activeIntervalMs?: number; idleIntervalMs?: number };
  profileId?: string;
}

export interface SlotInput {
  label?: string;
  target?: SlotTarget;
  onNewRound?: 'keep' | 'prompt';
  locked?: boolean;
}

/** REST API of the server (docs/PROTOCOL.md §2). */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);

  // --- Server ------------------------------------------------------------------------------

  version = () => this.request<VersionInfo>('GET', 'version');
  login = (password: string) => this.request<{ token: string }>('POST', 'login', { password });
  logout = () => this.request<undefined>('POST', 'logout');

  // --- Sources -----------------------------------------------------------------------------

  sources = () => this.request<SourceView[]>('GET', 'sources');
  createSource = (input: SourceInput) => this.request<SourceView>('POST', 'sources', input);
  updateSource = (id: string, patch: Partial<SourceInput>) =>
    this.request<SourceView>('PUT', `sources/${enc(id)}`, patch);
  deleteSource = (id: string) => this.request<undefined>('DELETE', `sources/${enc(id)}`);
  testSource = (id: string) =>
    this.request<ConnectionTestResult>('POST', `sources/${enc(id)}/test`);
  loginSource = (id: string) => this.request<undefined>('POST', `sources/${enc(id)}/login`);
  logoutSource = (id: string) => this.request<undefined>('POST', `sources/${enc(id)}/logout`);
  tables = (id: string) => this.request<TableInfo[]>('GET', `sources/${enc(id)}/tables`);

  // --- Stations ----------------------------------------------------------------------------

  stations = () => this.request<Station[]>('GET', 'stations');
  createStation = (name: string, sourceId: string) =>
    this.request<CreatedStation>('POST', 'stations', { name, sourceId });
  updateStation = (
    id: string,
    patch: { name?: string; sourceId?: string; templates?: StationTemplates },
  ) => this.request<Station>('PUT', `stations/${enc(id)}`, patch);
  deleteStation = (id: string) => this.request<undefined>('DELETE', `stations/${enc(id)}`);
  regenerateToken = (id: string) =>
    this.request<{ token: string }>('POST', `stations/${enc(id)}/token`);
  stationState = (id: string) => this.request<StationLiveState>('GET', `stations/${enc(id)}/state`);
  allManual = (id: string) => this.request<Station>('POST', `stations/${enc(id)}/manual`);

  setSlot = (id: string, slotId: string, input: SlotInput) =>
    this.request<Station>('PUT', `stations/${enc(id)}/slots/${enc(slotId)}`, input);
  deleteSlot = (id: string, slotId: string) =>
    this.request<Station>('DELETE', `stations/${enc(id)}/slots/${enc(slotId)}`);
  setLocked = (id: string, slotId: string, locked: boolean) =>
    this.request<Station>(
      'POST',
      `stations/${enc(id)}/slots/${enc(slotId)}/${locked ? 'lock' : 'unlock'}`,
    );

  fields = (id: string) =>
    this.request<FieldDetail[]>('GET', `stations/${enc(id)}/fields?lang=${this.i18n.language()}`);
  patchField = (id: string, fieldId: string, patch: FieldConfigPatch | null) =>
    this.request<Station>('PATCH', `stations/${enc(id)}/fields/${enc(fieldId)}`, patch);
  setValue = (id: string, fieldId: string, text: string) =>
    this.request<Station>('PUT', `stations/${enc(id)}/fields/${enc(fieldId)}/value`, { text });
  resetValue = (id: string, fieldId: string) =>
    this.request<Station>('DELETE', `stations/${enc(id)}/fields/${enc(fieldId)}/value`);
  answer = (id: string, fieldId: string, text: string) =>
    this.request<undefined>('POST', `stations/${enc(id)}/fields/${enc(fieldId)}/answer`, { text });

  // --- Profiles ----------------------------------------------------------------------------

  profiles = () => this.request<ProfileView[]>('GET', `profiles?lang=${this.i18n.language()}`);

  /** Address of the server API, next to the dock (`/dock/` → `/api/`). */
  url(path: string): string {
    return new URL(`../api/${path}`, this.document.baseURI).href;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    const token = this.session.token();
    if (token !== null) headers['authorization'] = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    let response: Response;
    try {
      response = await fetch(this.url(path), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiFailure(0, 'NETWORK', this.i18n.t().common.networkError);
    }
    if (response.status === 204 || response.status === 202) return undefined as T;
    const data: unknown = await response.json().catch(() => null);
    if (response.ok) return data as T;
    const error = (data as ApiErrorBody | null)?.error;
    if (response.status === 401 && error?.code === 'UNAUTHORIZED') {
      this.session.set(null);
      void this.router.navigate(['/login']);
    }
    throw new ApiFailure(
      response.status,
      error?.code ?? 'HTTP',
      error?.message ?? response.statusText,
    );
  }
}

const enc = encodeURIComponent;
