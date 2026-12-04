import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Set by the packaged server (`packaging/build-server.js`, esbuild banner): its version and the
 * folder of the program, which holds `dock/` and `profiles/`. Undeclared when run from the
 * repository (`tsx`, `dist/`).
 */
declare const TEXTE_DISTANT_BUNDLE: { version: string; dir: string } | undefined;

export interface AppFiles {
  version: string;
  /** Packaged server (a release), not run from the repository. */
  packaged: boolean;
  /** Build of the Angular dock. */
  dockDir: string;
  /** Game profiles (`*.json`). */
  profilesDir: string;
}

let found: AppFiles | undefined;

/** Files shipped with the server: next to the program once packaged, else in the repository. */
export function appFiles(): AppFiles {
  found ??= locate();
  return found;
}

function locate(): AppFiles {
  if (typeof TEXTE_DISTANT_BUNDLE !== 'undefined') {
    const { version, dir } = TEXTE_DISTANT_BUNDLE;
    return {
      version,
      packaged: true,
      dockDir: path.join(dir, 'dock'),
      profilesDir: path.join(dir, 'profiles'),
    };
  }
  // `src/` and `dist/` are at the same depth in packages/server.
  const root = (relative: string) =>
    fileURLToPath(new URL(`../../../${relative}`, import.meta.url));
  const manifest = JSON.parse(readFileSync(root('packages/server/package.json'), 'utf8')) as {
    version: string;
  };
  return {
    version: manifest.version,
    packaged: false,
    dockDir: root('packages/dock/dist/browser/'),
    profilesDir: root('profiles/'),
  };
}
