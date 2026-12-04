import { describe, expect, it, vi } from 'vitest';
import { isNewerVersion, LATEST_RELEASE_URL, releaseFromAnswer, UpdateChecker } from './updates.js';

const PAGE = 'https://github.com/Arslack/GetpairdOBSPlugin/releases/tag/v1.3.0';

describe('isNewerVersion', () => {
  it('compares major, minor and patch as numbers', () => {
    expect(isNewerVersion('v1.3.0', '1.2.9')).toBe(true);
    expect(isNewerVersion('1.10.0', '1.9.0')).toBe(true);
    expect(isNewerVersion('2.0.0', '1.99.99')).toBe(true);
    expect(isNewerVersion('1.2.3', '1.2.3')).toBe(false);
    expect(isNewerVersion('1.2.2', '1.2.3')).toBe(false);
    expect(isNewerVersion('v1.3', '1.2.9')).toBe(true);
  });

  it('never offers an empty tag', () => {
    expect(isNewerVersion('', '1.0.0')).toBe(false);
  });
});

describe('releaseFromAnswer', () => {
  it('reads the tag and the page of the release', () => {
    expect(releaseFromAnswer({ tag_name: 'v1.3.0', html_url: PAGE })).toEqual({
      version: '1.3.0',
      url: PAGE,
    });
  });

  it('ignores drafts, pre-releases and junk', () => {
    expect(releaseFromAnswer({ tag_name: 'v1.3.0', html_url: PAGE, draft: true })).toBeNull();
    expect(releaseFromAnswer({ tag_name: 'v1.3.0', html_url: PAGE, prerelease: true })).toBeNull();
    expect(releaseFromAnswer({ message: 'Not Found' })).toBeNull();
    expect(releaseFromAnswer(null)).toBeNull();
  });

  it('only links to the releases of the project', () => {
    expect(releaseFromAnswer({ tag_name: 'v1.3.0', html_url: 'https://evil.example/' })).toEqual({
      version: '1.3.0',
      url: 'https://github.com/Arslack/GetpairdOBSPlugin/releases/',
    });
  });
});

describe('UpdateChecker', () => {
  const answer = (body: unknown, status = 200) =>
    vi.fn<typeof fetch>().mockImplementation(async () => Response.json(body, { status }));

  it('keeps and announces a newer release once', async () => {
    const fetch = answer({ tag_name: 'v1.3.0', html_url: PAGE });
    const onFound = vi.fn();
    const checker = new UpdateChecker({ current: '1.2.0', fetch, onFound });
    await checker.check();
    await checker.check();
    expect(fetch).toHaveBeenCalledWith(LATEST_RELEASE_URL, expect.anything());
    expect(checker.latest).toEqual({ version: '1.3.0', url: PAGE });
    expect(onFound).toHaveBeenCalledTimes(1);
  });

  it('keeps nothing when up to date, refused or offline', async () => {
    for (const fetcher of [
      answer({ tag_name: 'v1.2.0', html_url: PAGE }),
      answer({ message: 'rate limited' }, 403),
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed')),
    ]) {
      const checker = new UpdateChecker({ current: '1.2.0', fetch: fetcher });
      await checker.check();
      expect(checker.latest).toBeNull();
    }
  });

  it('checks at start, then on its interval, sooner after a failure', async () => {
    vi.useFakeTimers();
    try {
      const fetch = answer({ tag_name: 'v1.2.0', html_url: PAGE });
      const options = { current: '1.2.0', fetch, intervalMs: 1000, retryMs: 100 };
      const checker = new UpdateChecker(options);
      checker.start();
      checker.start();
      await vi.advanceTimersByTimeAsync(2500);
      expect(fetch).toHaveBeenCalledTimes(3);
      checker.stop();
      await vi.advanceTimersByTimeAsync(5000);
      expect(fetch).toHaveBeenCalledTimes(3);

      const offline = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'));
      const retrying = new UpdateChecker({ ...options, fetch: offline });
      retrying.start();
      await vi.advanceTimersByTimeAsync(250);
      expect(offline).toHaveBeenCalledTimes(3);
      retrying.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
