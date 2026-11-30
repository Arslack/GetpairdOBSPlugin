import { defineConfig } from 'vitest/config';

// Resolve workspace packages to their TypeScript sources (the "source" export condition),
// so tests never depend on a previous build.
export default defineConfig({
  ssr: { resolve: { conditions: ['source', 'module', 'node'] } },
  test: { name: 'server', include: ['src/**/*.test.ts'] },
});
