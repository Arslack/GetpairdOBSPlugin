import { getpairdProvider } from './getpaird/provider.js';
import {
  ProviderError,
  type BrowserLoginTarget,
  type ProviderDefinition,
  type ProviderDeps,
  type ProviderInstance,
} from './types.js';

/** Type-erased provider, as stored by the registry: it validates raw configurations itself. */
export interface RegisteredProvider {
  id: string;
  displayName: string;
  secretFields: readonly string[];
  /** Validates `config` (e.g. as received from the dock), then creates the instance. */
  create(config: unknown, deps?: Partial<ProviderDeps>): ProviderInstance;
  /** Validates `config`; `null` when this configuration cannot log in with a browser. */
  browserLogin(config: unknown): BrowserLoginTarget | null;
}

/** Pairing sites known to the server. See docs/PROVIDERS.md to add one. */
export class ProviderRegistry {
  private readonly providers = new Map<string, RegisteredProvider>();

  register<C extends Record<string, unknown>>(definition: ProviderDefinition<C>): this {
    if (this.providers.has(definition.id)) {
      throw new Error(`Provider "${definition.id}" is already registered`);
    }
    const parse = (config: unknown): C => {
      const parsed = definition.configSchema.safeParse(config);
      if (!parsed.success) {
        const message = parsed.error.issues.map((issue) => issue.message).join(' ');
        throw new ProviderError('INVALID_CONFIG', message);
      }
      return parsed.data;
    };
    this.providers.set(definition.id, {
      id: definition.id,
      displayName: definition.displayName,
      secretFields: definition.secretFields,
      create: (config, deps) => definition.create(parse(config), deps),
      browserLogin: (config) => definition.browserLogin?.(parse(config)) ?? null,
    });
    return this;
  }

  get(id: string): RegisteredProvider | undefined {
    return this.providers.get(id);
  }

  list(): RegisteredProvider[] {
    return [...this.providers.values()];
  }
}

export function createDefaultRegistry(): ProviderRegistry {
  return new ProviderRegistry().register(getpairdProvider);
}
