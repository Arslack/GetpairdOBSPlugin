import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONFIG_FILE, ConfigStore } from './config-store.js';
import { resolveDataDir } from './data-dir.js';
import { StorageError, writeFileAtomic } from './files.js';
import { KEY_FILE, SECRETS_FILE, SecretStore } from './secret-store.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'texte-distant-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('resolveDataDir', () => {
  it('prefers TEXTE_DISTANT_DATA_DIR', () => {
    expect(resolveDataDir({ TEXTE_DISTANT_DATA_DIR: '/srv/td' }, 'linux', '/home/u')).toBe(
      '/srv/td',
    );
  });

  it.each([
    [
      'win32',
      { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' },
      'C:\\Users\\u\\AppData\\Roaming\\TexteDistant',
    ],
    ['linux', {}, '/home/u/.local/share/texte-distant'],
    ['linux', { XDG_DATA_HOME: '/data' }, '/data/texte-distant'],
    ['darwin', {}, '/home/u/Library/Application Support/TexteDistant'],
  ] as const)('%s default', (platform, env, expected) => {
    const home = platform === 'win32' ? 'C:\\Users\\u' : '/home/u';
    expect(resolveDataDir(env, platform, home)).toBe(expected);
  });
});

describe('writeFileAtomic', () => {
  it('creates folders, replaces the file and leaves no temporary file', async () => {
    const file = path.join(dir, 'sub', 'a.json');
    await writeFileAtomic(file, 'one');
    await writeFileAtomic(file, 'two');
    expect(await readFile(file, 'utf8')).toBe('two');
    expect(await readdir(path.dirname(file))).toEqual(['a.json']);
  });
});

describe('ConfigStore', () => {
  it('starts empty and keeps the saved Sources', async () => {
    const store = await ConfigStore.open(dir);
    expect(store.sources).toEqual([]);
    await store.saveSources([
      {
        id: 's1',
        name: 'Samedi',
        providerId: 'getpaird',
        enabled: true,
        config: { url: 'x' },
        polling: { activeIntervalMs: 500, idleIntervalMs: 5000 },
      },
    ]);
    const reopened = await ConfigStore.open(dir);
    expect(reopened.sources.map((s) => s.name)).toEqual(['Samedi']);
  });

  it('reports a damaged file instead of losing it', async () => {
    await writeFile(path.join(dir, CONFIG_FILE), '{ broken');
    await expect(ConfigStore.open(dir)).rejects.toBeInstanceOf(StorageError);
    await writeFile(path.join(dir, CONFIG_FILE), '{"version": 99}');
    await expect(ConfigStore.open(dir)).rejects.toThrow(/config\.json/);
  });
});

describe('SecretStore', () => {
  it('encrypts the secrets and reads them back', async () => {
    const store = await SecretStore.open(dir);
    await store.set('s1', { cookie: 'getpaird_session=TOP-SECRET' });
    const raw = await readFile(path.join(dir, SECRETS_FILE), 'utf8');
    expect(raw).not.toContain('TOP-SECRET');
    expect(raw).not.toContain('getpaird_session');
    expect(JSON.parse(raw)).toMatchObject({ version: 1, algorithm: 'aes-256-gcm' });

    const reopened = await SecretStore.open(dir);
    expect(reopened.get('s1')).toEqual({ cookie: 'getpaird_session=TOP-SECRET' });
    expect(reopened.get('unknown')).toEqual({});
  });

  it('returns copies and deletes a Source', async () => {
    const store = await SecretStore.open(dir);
    await store.set('s1', { cookie: 'a' });
    store.get('s1')['cookie'] = 'changed';
    expect(store.get('s1')).toEqual({ cookie: 'a' });
    await store.delete('s1');
    expect((await SecretStore.open(dir)).get('s1')).toEqual({});
  });

  it.skipIf(process.platform === 'win32')('keeps the key and secrets private (600)', async () => {
    const store = await SecretStore.open(dir);
    await store.set('s1', { cookie: 'a' });
    expect((await stat(path.join(dir, KEY_FILE))).mode & 0o777).toBe(0o600);
    expect((await stat(path.join(dir, SECRETS_FILE))).mode & 0o777).toBe(0o600);
  });

  it('refuses secrets encrypted with another key', async () => {
    await (await SecretStore.open(dir)).set('s1', { cookie: 'a' });
    await writeFile(path.join(dir, KEY_FILE), Buffer.alloc(32, 7));
    await expect(SecretStore.open(dir)).rejects.toThrow(/déchiffrer/);
  });

  it('refuses a key of the wrong size', async () => {
    await writeFile(path.join(dir, KEY_FILE), 'short');
    await expect(SecretStore.open(dir)).rejects.toThrow(/32 octets/);
  });
});
