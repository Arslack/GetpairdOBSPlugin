import { defineConfig } from 'vitest/config';

// Extra Vitest settings merged by the Angular unit-test builder (`runnerConfig` in angular.json):
// resolve workspace packages to their TypeScript sources, as the build does.
export default defineConfig({
  resolve: { conditions: ['source', 'module', 'browser', 'development|production'] },
});
