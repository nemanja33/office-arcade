import tseslint from 'typescript-eslint';

const wsAndCloudflare = [{ name: 'ws', message: 'Only adapters/ may import ws.' }];
const cloudflarePatterns = [
  {
    group: ['cloudflare:*', '@cloudflare/*'],
    message: 'Only adapters/ may import Cloudflare modules.',
  },
];

/** Rules shared by all TypeScript. Packages extend these blocks instead of copying them. */
export const baseRules = {
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/ban-ts-comment': [
    'error',
    { 'ts-ignore': true, 'ts-nocheck': true, 'ts-expect-error': 'allow-with-description' },
  ],
  'no-restricted-exports': [
    'error',
    {
      restrictDefaultExports: {
        direct: true,
        named: true,
        defaultFrom: true,
        namedFrom: true,
        namespaceFrom: true,
      },
    },
  ],
};

export const sharedBlock = {
  name: 'office-arcade/shared',
  files: ['packages/shared/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: wsAndCloudflare,
        patterns: [
          ...cloudflarePatterns,
          { group: ['@angular/*'], message: 'shared is framework-free.' },
          {
            group: [
              '**/packages/server/**',
              '**/packages/web/**',
              '**/games/**',
              '../**/server/**',
              '../**/web/**',
            ],
            message: 'shared imports no other workspace code.',
          },
          { group: ['@games/*'], message: 'shared imports no other workspace code.' },
        ],
      },
    ],
  },
};

export const serverBlock = {
  name: 'office-arcade/server-core',
  files: ['packages/server/src/**/*.ts'],
  ignores: ['packages/server/src/adapters/**'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: wsAndCloudflare,
        patterns: [
          ...cloudflarePatterns,
          { group: ['@angular/*'], message: 'The server never imports Angular.' },
          { group: ['**/packages/web/**'], message: 'The server never imports the web package.' },
        ],
      },
    ],
  },
};

export const gamesServerBlock = {
  name: 'office-arcade/games-server',
  files: ['games/*/server/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: wsAndCloudflare,
        patterns: [
          ...cloudflarePatterns,
          { group: ['@angular/*'], message: 'Game rules never import Angular.' },
          {
            group: ['**/packages/server/**', '**/packages/web/**'],
            message: 'Game rules import only @office-arcade/shared.',
          },
          { group: ['@games/*', '**/games/*/**'], message: 'Games never import each other.' },
        ],
      },
    ],
  },
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.angular/**',
      '**/.wrangler/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'mocks/**',
      'packages/web/**',
      'games/*/web/**',
    ],
  },
  ...tseslint.configs.recommended,
  { name: 'office-arcade/base', files: ['**/*.ts'], rules: baseRules },
  sharedBlock,
  serverBlock,
  gamesServerBlock,
  {
    name: 'office-arcade/config-files',
    files: ['**/*.config.{js,ts,mjs,cjs}'],
    rules: { 'no-restricted-exports': 'off' },
  },
  {
    // The Workers runtime loads the entry module's default export; no other file may use one.
    name: 'office-arcade/worker-entry',
    files: ['**/adapters/do/worker.ts'],
    rules: { 'no-restricted-exports': 'off' },
  },
);
