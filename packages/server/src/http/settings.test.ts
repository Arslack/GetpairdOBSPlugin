import { describe, expect, it } from 'vitest';
import { sameSecret } from '../util.js';
import { DockAuth } from './dock-auth.js';
import {
  DEFAULT_HOST,
  DEFAULT_PORT,
  isOpenToNetwork,
  readServerSettings,
  serverUrls,
  SettingsError,
} from './settings.js';

describe('serverUrls', () => {
  it('gives the listening address and the one to open on this PC', () => {
    expect(serverUrls({ host: '127.0.0.1', port: 9000 })).toEqual({
      listening: 'http://127.0.0.1:9000',
      local: 'http://127.0.0.1:9000',
    });
    expect(serverUrls({ host: '0.0.0.0', port: 8787 }).local).toBe('http://127.0.0.1:8787');
    expect(serverUrls({ host: '::', port: 8787 })).toEqual({
      listening: 'http://[::]:8787',
      local: 'http://127.0.0.1:8787',
    });
    expect(serverUrls({ host: '::1', port: 8787 }).local).toBe('http://[::1]:8787');
  });
});

describe('readServerSettings', () => {
  it('listens on this PC only by default, without password', () => {
    expect(readServerSettings({})).toEqual({
      host: DEFAULT_HOST,
      port: DEFAULT_PORT,
      dockPassword: null,
      allowedHosts: [],
      checkUpdates: true,
    });
  });

  it('reads host, port and password', () => {
    expect(
      readServerSettings({
        TEXTE_DISTANT_HOST: ' 0.0.0.0 ',
        TEXTE_DISTANT_PORT: '9000',
        TEXTE_DISTANT_DOCK_PASSWORD: 'pass',
        TEXTE_DISTANT_ALLOWED_HOSTS: ' PC-OBS, ',
        TEXTE_DISTANT_UPDATE_CHECK: 'OFF',
      }),
    ).toEqual({
      host: '0.0.0.0',
      port: 9000,
      dockPassword: 'pass',
      allowedHosts: ['pc-obs'],
      checkUpdates: false,
    });
  });

  it.each(['abc', '0', '70000', '80.5'])('rejects the port %s', (port) => {
    expect(() => readServerSettings({ TEXTE_DISTANT_PORT: port })).toThrow(SettingsError);
  });

  it('refuses an unknown update check setting', () => {
    expect(() => readServerSettings({ TEXTE_DISTANT_UPDATE_CHECK: 'yes' })).toThrow(SettingsError);
  });

  it('tells a network address from this PC', () => {
    expect(isOpenToNetwork('127.0.0.1')).toBe(false);
    expect(isOpenToNetwork('localhost')).toBe(false);
    expect(isOpenToNetwork('0.0.0.0')).toBe(true);
  });
});

describe('DockAuth', () => {
  it('allows everything without password and refuses logins', () => {
    const auth = new DockAuth(null);
    expect(auth.required).toBe(false);
    expect(auth.allows(undefined)).toBe(true);
    expect(auth.login('x')).toBeNull();
  });

  it('gives a session for the right password until logout', () => {
    const auth = new DockAuth('pass');
    expect(auth.allows(undefined)).toBe(false);
    expect(auth.login('wrong')).toBeNull();
    const session = auth.login('pass');
    expect(session).not.toBeNull();
    expect(auth.allows(session ?? '')).toBe(true);
    expect(auth.allows('other')).toBe(false);
    auth.logout(session ?? '');
    expect(auth.allows(session ?? '')).toBe(false);
  });

  it('compares secrets of different lengths', () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abc', 'abcd')).toBe(false);
  });
});
