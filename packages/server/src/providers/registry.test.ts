import { fr } from '@texte-distant/shared';
import { describe, expect, it } from 'vitest';
import { getpairdProvider } from './getpaird/provider.js';
import { createDefaultRegistry, ProviderRegistry } from './registry.js';
import { ProviderError } from './types.js';

describe('ProviderRegistry', () => {
  it('registers getpaird by default, with the cookie as a secret', () => {
    const registry = createDefaultRegistry();
    expect(registry.list().map((p) => p.id)).toEqual(['getpaird']);
    expect(registry.get('getpaird')?.secretFields).toEqual(['cookie']);
    expect(registry.get('unknown')).toBeUndefined();
  });

  it('opens the getpaird login page for a browser login, never in replay mode', () => {
    const provider = createDefaultRegistry().get('getpaird');
    expect(provider?.browserLogin({ url: 'https://getpaird.io/overlay/x/data' })).toEqual({
      startUrl: 'https://getpaird.io/login',
      cookieUrl: 'https://getpaird.io/overlay/x/data',
      secretField: 'cookie',
    });
    expect(provider?.browserLogin({ mode: 'replay', replayFile: 'a.json' })).toBeNull();
  });

  it('refuses to register the same provider twice', () => {
    const registry = new ProviderRegistry().register(getpairdProvider);
    expect(() => registry.register(getpairdProvider)).toThrow(/already registered/);
  });

  it('validates the raw configuration before creating an instance', () => {
    const provider = createDefaultRegistry().get('getpaird');
    expect(provider?.create({ url: 'https://getpaird.io/overlay/x/data' })).toBeDefined();
    expect(() => provider?.create({ url: 'pas une url' })).toThrow(
      expect.objectContaining({ code: 'INVALID_CONFIG', message: fr.config.invalidUrl }),
    );
    expect(() => provider?.create({ url: 'pas une url' })).toThrow(ProviderError);
  });
});
