import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Mirrors the paths in tsconfig.base.json (no vite-tsconfig-paths: not an approved dependency).
const root = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: '@office-arcade/shared', replacement: root('packages/shared/src/index.ts') },
      { find: /^@games\/(.*)$/, replacement: root('games/$1') },
    ],
  },
  // Game rules live in games/*/server and are tested by this package without per-game config.
  test: {
    include: ['src/**/*.test.ts', '../../games/*/server/**/*.test.ts'],
    server: { deps: { inline: [/@office-arcade\/shared/] } },
  },
});
