import { defineConfig } from 'vitest/config';

// Root entry point to run the Node packages' tests together (`pnpm vitest`).
// The Angular dock runs its own tests through `ng test`.
export default defineConfig({
  test: {
    projects: ['packages/shared', 'packages/server'],
  },
});
