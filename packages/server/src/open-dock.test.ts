import { describe, expect, it, vi } from 'vitest';
import { openCommand, openDock } from './open-dock.js';

const URL = 'http://127.0.0.1:9000';

describe('openCommand', () => {
  it('uses the default browser of each system', () => {
    expect(openCommand(URL, 'win32')).toEqual({
      command: 'rundll32',
      args: ['url.dll,FileProtocolHandler', URL],
    });
    expect(openCommand(URL, 'darwin')).toEqual({ command: 'open', args: [URL] });
    expect(openCommand(URL, 'linux')).toEqual({ command: 'xdg-open', args: [URL] });
  });
});

describe('openDock', () => {
  it('waits for a server that is starting, then opens its dock', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const fetch = vi.fn<typeof globalThis.fetch>(async () => {
        calls += 1;
        if (calls < 3) throw new TypeError('fetch failed');
        return Response.json({ status: 'ok' });
      });
      const open = vi.fn();
      const opened = openDock(URL, { fetch, open });
      await vi.advanceTimersByTimeAsync(1000);
      expect(await opened).toBe(true);
      expect(fetch).toHaveBeenCalledWith(`${URL}/api/health`, expect.anything());
      expect(open).toHaveBeenCalledWith(`${URL}/dock/`);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the dock anyway when the server never answers', async () => {
    vi.useFakeTimers();
    try {
      const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new TypeError('down'));
      const open = vi.fn();
      const opened = openDock(URL, { fetch, open, waitMs: 2000 });
      await vi.advanceTimersByTimeAsync(3000);
      expect(await opened).toBe(false);
      expect(open).toHaveBeenCalledWith(`${URL}/dock/`);
    } finally {
      vi.useRealTimers();
    }
  });
});
