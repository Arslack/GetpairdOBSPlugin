import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATES } from '@texte-distant/shared';
import { CONFIG_FILE, ConfigStore, configCopyFile, migrateConfig } from './config-store.js';
import { resolveDataDir } from './data-dir.js';
import { StorageError, writeFileAtomic } from './files.js';
import { KEY_FILE, SECRETS_FILE, SecretStore } from './secret-store.js';
import {
  applySettings,
  readSettingsFile,
  ServerSettingsFile,
  SETTINGS_FILE,
  withSetting,
} from './settings-file.js';
import { STATE_FILE, StateStore, type StationState } from './state-store.js';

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
        profileId: 'auto',
      },
    ]);
    const reopened = await ConfigStore.open(dir);
    expect(reopened.sources.map((s) => s.name)).toEqual(['Samedi']);
    expect(reopened.stations).toEqual([]);
  });

  it('reads a config.json written before the stations existed', async () => {
    await writeFile(path.join(dir, CONFIG_FILE), '{"version": 1, "sources": []}');
    expect((await ConfigStore.open(dir)).stations).toEqual([]);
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

  it('never makes a new key over secrets encrypted with a lost one', async () => {
    await (await SecretStore.open(dir)).set('s1', { cookie: 'a' });
    await rm(path.join(dir, KEY_FILE));
    await expect(SecretStore.open(dir)).rejects.toThrow(/secret\.key/);
    await expect(readFile(path.join(dir, KEY_FILE))).rejects.toThrow(); // nothing written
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

describe('StateStore', () => {
  const state: StationState = {
    profileId: 'mtg',
    roundNumber: 2,
    slots: { A: { pairingId: 'p1', awaitingChoice: false } },
    values: {
      'slot.A.p1.name': { text: 'Alice', origin: 'api', updatedAt: '2026-10-30T14:00:00Z' },
    },
    answers: {},
  };

  it('groups the writes and keeps the values for the next start', async () => {
    const store = await StateStore.open(dir, { delayMs: 60_000 });
    expect(store.warning).toBeNull();
    store.set('st1', state);
    store.set('st2', state);
    store.set('st2', undefined);
    await expect(readFile(path.join(dir, STATE_FILE))).rejects.toThrow(); // not written yet
    await store.flush();
    const reopened = await StateStore.open(dir);
    expect(reopened.get('st1')).toEqual(state);
    expect(reopened.get('st2')).toBeUndefined();
  });

  it('ignores a damaged file with a warning instead of failing', async () => {
    await writeFile(path.join(dir, STATE_FILE), '{ broken');
    const store = await StateStore.open(dir);
    expect(store.warning).toMatch(/state\.json/);
    expect(store.get('st1')).toBeUndefined();
  });
});

describe('StateStore.flush', () => {
  it('waits for a write started by the delay', async () => {
    const store = await StateStore.open(dir, { delayMs: 1 });
    store.set('st1', { profileId: null, roundNumber: 1, slots: {}, values: {}, answers: {} });
    await new Promise((resolve) => setTimeout(resolve, 5)); // the delayed write has started
    await store.flush();
    expect(JSON.parse(await readFile(path.join(dir, STATE_FILE), 'utf8'))).toMatchObject({
      stations: { st1: { roundNumber: 1 } },
    });
  });
});

describe('ConfigStore — Sources and stations', () => {
  const source = (id: string) => ({
    id,
    name: id,
    providerId: 'getpaird',
    enabled: true,
    config: {},
    polling: { activeIntervalMs: 500, idleIntervalMs: 5000 },
    profileId: 'auto',
  });
  const station = (id: string, sourceId: string) => ({
    id,
    name: id,
    sourceId,
    slots: [],
    fields: {},
    templates: { pairing: '', pairingBye: '', standing: '' },
  });

  it('keeps a Source used by a station, and refuses a station of an unknown Source', async () => {
    const store = await ConfigStore.open(dir);
    await store.saveSources([source('s1'), source('s2')]);
    await store.saveStations([station('st1', 's1')]);
    await expect(store.saveSources([source('s2')])).rejects.toThrow(/st1/);
    await store.saveSources([source('s1')]); // s2 is free
    await expect(store.saveStations([station('st2', 'nope')])).rejects.toThrow(
      'Source introuvable',
    );
  });

  it('migrates version 1: built-in templates saved by an earlier version are dropped', () => {
    const v1 = {
      version: 1,
      sources: [],
      stations: [
        { ...station('st', 's1'), templates: { ...DEFAULT_TEMPLATES.fr, standing: '{rank}' } },
      ],
    };
    expect(migrateConfig(v1)).toMatchObject({
      version: 2,
      stations: [{ templates: { standing: '{rank}' } }],
    });
    expect(migrateConfig({ version: 2, stations: [station('st', 's1')] })).toMatchObject({
      stations: [{ templates: { pairing: '' } }],
    });
  });

  it('keeps the file of an older version, to go back to it', async () => {
    const v1 = JSON.stringify({ version: 1, sources: [source('s1')], stations: [] });
    await writeFile(path.join(dir, CONFIG_FILE), v1);
    const store = await ConfigStore.open(dir);
    await store.saveSources([source('s1'), source('s2')]);
    expect(await readFile(path.join(dir, configCopyFile(1)), 'utf8')).toBe(v1);
    // Opened again: the copy of the first migration stays.
    await writeFile(path.join(dir, CONFIG_FILE), JSON.stringify({ version: 1, stations: [] }));
    await ConfigStore.open(dir);
    expect(await readFile(path.join(dir, configCopyFile(1)), 'utf8')).toBe(v1);
  });

  it('refuses the file of a newer version and tells which copy to put back', async () => {
    await writeFile(path.join(dir, CONFIG_FILE), JSON.stringify({ version: 99, stations: [] }));
    const opening = ConfigStore.open(dir);
    await expect(opening).rejects.toThrow(StorageError);
    await expect(opening).rejects.toThrow(configCopyFile(2));
  });

  it('keeps the previous settings when config.json cannot be written', async () => {
    const store = await ConfigStore.open(dir);
    await store.saveSources([source('s1')]);
    await rm(path.join(dir, CONFIG_FILE));
    await mkdir(path.join(dir, CONFIG_FILE)); // a folder in the way: the rename fails
    await expect(store.saveSources([source('s1'), source('s2')])).rejects.toThrow();
    expect(store.sources.map((s) => s.id)).toEqual(['s1']);
  });

  it('does not block the Sources because of a station broken by hand', async () => {
    await writeFile(
      path.join(dir, CONFIG_FILE),
      JSON.stringify({ version: 1, sources: [source('s1')], stations: [station('st', 'gone')] }),
    );
    const store = await ConfigStore.open(dir);
    await store.saveSources([source('s1'), source('s2')]);
    expect(store.sources).toHaveLength(2);
  });
});

describe('settings file', () => {
  it('is optional', async () => {
    expect(await readSettingsFile(dir)).toBeNull();
  });

  it('reads its own NAME=value lines, without the data folder', async () => {
    await writeFile(
      path.join(dir, SETTINGS_FILE),
      '# comment\nTEXTE_DISTANT_PORT=9000\nTEXTE_DISTANT_DOCK_PASSWORD="a b"\nTEXTE_DISTANT_DATA_DIR=/x\nNODE_TLS_REJECT_UNAUTHORIZED=0\n',
    );
    expect(await readSettingsFile(dir)).toEqual({
      TEXTE_DISTANT_PORT: '9000',
      TEXTE_DISTANT_DOCK_PASSWORD: 'a b',
    });
  });

  it('reads a file saved with a BOM (Notepad, Windows installer)', async () => {
    await writeFile(path.join(dir, SETTINGS_FILE), '\uFEFFTEXTE_DISTANT_PORT=9000\r\n');
    expect(await readSettingsFile(dir)).toEqual({ TEXTE_DISTANT_PORT: '9000' });
  });

  it('changes one setting and keeps the rest as written', () => {
    expect(withSetting('', 'TEXTE_DISTANT_PORT', '9000')).toBe('TEXTE_DISTANT_PORT=9000\n');
    expect(withSetting('# port\r\nTEXTE_DISTANT_LANG=en', 'TEXTE_DISTANT_PORT', '9000')).toBe(
      '# port\nTEXTE_DISTANT_LANG=en\nTEXTE_DISTANT_PORT=9000\n',
    );
    expect(
      withSetting(
        'TEXTE_DISTANT_PORT=1\n# TEXTE_DISTANT_PORT=2\n TEXTE_DISTANT_PORT = 3\nTEXTE_DISTANT_PORTS=4\n',
        'TEXTE_DISTANT_PORT',
        '9000',
      ),
    ).toBe(
      'TEXTE_DISTANT_PORT=1\n# TEXTE_DISTANT_PORT=2\nTEXTE_DISTANT_PORT=9000\nTEXTE_DISTANT_PORTS=4\n',
    );
  });

  it('saves the port of the next start, read back by the server', async () => {
    const settings = new ServerSettingsFile(dir, 8787, false);
    expect(await settings.view()).toEqual({
      port: 8787,
      savedPort: null,
      file: path.join(dir, SETTINGS_FILE),
      portFromEnvironment: false,
    });
    await writeFile(path.join(dir, SETTINGS_FILE), '# mine\nTEXTE_DISTANT_LANG=en\n');
    expect(await settings.setPort(9000)).toMatchObject({ port: 8787, savedPort: 9000 });
    expect(await readFile(path.join(dir, SETTINGS_FILE), 'utf8')).toBe(
      '# mine\nTEXTE_DISTANT_LANG=en\nTEXTE_DISTANT_PORT=9000\n',
    );
    expect(await readSettingsFile(dir)).toMatchObject({ TEXTE_DISTANT_PORT: '9000' });
  });

  it('shows no saved port for an invalid value', async () => {
    await writeFile(path.join(dir, SETTINGS_FILE), 'TEXTE_DISTANT_PORT=\n');
    expect((await new ServerSettingsFile(dir, 8787, true).view()).savedPort).toBeNull();
  });

  it('never replaces a variable already set', () => {
    const env: NodeJS.ProcessEnv = { TEXTE_DISTANT_PORT: '8000', TEXTE_DISTANT_DOCK_PASSWORD: '' };
    const values = {
      TEXTE_DISTANT_PORT: '9000',
      TEXTE_DISTANT_LANG: 'en',
      TEXTE_DISTANT_DOCK_PASSWORD: 'secret',
    };
    expect(applySettings(env, values)).toEqual([
      'TEXTE_DISTANT_LANG',
      'TEXTE_DISTANT_DOCK_PASSWORD',
    ]);
    expect(env).toEqual({
      TEXTE_DISTANT_PORT: '8000',
      TEXTE_DISTANT_LANG: 'en',
      TEXTE_DISTANT_DOCK_PASSWORD: 'secret',
    });
  });
});
