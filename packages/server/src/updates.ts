import type { ReleaseInfo } from '@texte-distant/shared';
import * as z from 'zod';

/** Latest published release (drafts and pre-releases are never "latest" on GitHub). */
export const LATEST_RELEASE_URL =
  'https://api.github.com/repos/Arslack/GetpairdOBSPlugin/releases/latest';
const RELEASES_PAGE = 'https://github.com/Arslack/GetpairdOBSPlugin/releases/';
const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

/** `v1.2.3-beta` → [1, 2, 3]; a missing or invalid part counts as 0 (as the OBS plugin). */
function versionParts(version: string): [number, number, number] {
  const parts: [number, number, number] = [0, 0, 0];
  const match = /^[vV]?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(version);
  if (match) for (let i = 0; i < 3; i++) parts[i] = Number(match[i + 1] ?? 0);
  return parts;
}

/** `candidate` (`v1.2.0`) is a newer release than `current` (`1.1.3`); pre-releases never are. */
export function isNewerVersion(candidate: string, current: string): boolean {
  if (candidate === '' || candidate.includes('-')) return false;
  const a = versionParts(candidate);
  const b = versionParts(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

const releaseAnswer = z.object({
  tag_name: z.string().min(1),
  html_url: z.string(),
  draft: z.boolean().optional(),
  prerelease: z.boolean().optional(),
});

/** Release of a GitHub answer (`releases/latest`); `null` for a draft, a pre-release or junk. */
export function releaseFromAnswer(answer: unknown): ReleaseInfo | null {
  const parsed = releaseAnswer.safeParse(answer);
  if (!parsed.success || parsed.data.draft === true || parsed.data.prerelease === true) {
    return null;
  }
  const { tag_name: tag, html_url: page } = parsed.data;
  // Only a page of this project is ever shown as a link in the dock.
  const url = page.startsWith(RELEASES_PAGE) ? page : RELEASES_PAGE;
  return { version: tag.replace(/^[vV]/, ''), url };
}

export interface UpdateCheckerOptions {
  /** Version of this server. */
  current: string;
  fetch?: typeof fetch;
  intervalMs?: number;
  /** Called once per newer release found. */
  onFound?: (release: ReleaseInfo) => void;
}

/**
 * Looks for a newer release on GitHub at start, then twice a day (PLAN.md §17). Failures are
 * silent: no network is a normal case for a local server.
 */
export class UpdateChecker {
  private found: ReleaseInfo | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly options: UpdateCheckerOptions) {}

  /** Newer release found, if any. */
  get latest(): ReleaseInfo | null {
    return this.found;
  }

  start(): void {
    if (this.timer !== null) return;
    void this.check();
    this.timer = setInterval(() => void this.check(), this.options.intervalMs ?? CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  async check(): Promise<void> {
    const { current, onFound } = this.options;
    let release: ReleaseInfo | null;
    try {
      const response = await (this.options.fetch ?? fetch)(LATEST_RELEASE_URL, {
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': `texte-distant-server/${current}`,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) return;
      release = releaseFromAnswer(await response.json());
    } catch {
      return;
    }
    if (release === null || !isNewerVersion(release.version, current)) return;
    if (release.version === this.found?.version) return;
    this.found = release;
    onFound?.(release);
  }
}
