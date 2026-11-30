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

  it('refuses to register the same provider twice', () => {
    const registry = new ProviderRegistry().register(getpairdProvider);
    expect(() => registry.register(getpairdProvider)).toThrow(/already registered/);
  });

  it('validates the raw configuration before creating an instance', () => {
    const provider = createDefaultRegistry().get('getpaird');
    expect(provider?.create({ url: 'https://getpaird.io/overlay/x/data' })).toBeDefined();
    try {
      provider?.create({ url: 'pas une url' });
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ProviderError);
      expect((error as ProviderError).code).toBe('INVALID_CONFIG');
      expect((error as ProviderError).message).toContain("URL d'overlay invalide");
    }
  });
});
