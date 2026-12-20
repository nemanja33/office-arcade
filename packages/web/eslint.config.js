import angular from 'angular-eslint';
import tseslint from 'typescript-eslint';
import { baseRules } from '../../eslint.config.js';

// The root config ignores packages/web; this config owns it and reuses the root rules.

export default tseslint.config(
  { ignores: ['dist/**', '.angular/**', 'playwright-report/**', 'test-results/**'] },
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [...angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } },
    rules: {
      ...baseRules,
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
      '@angular-eslint/prefer-standalone': 'error',
      '@angular-eslint/prefer-on-push-component-change-detection': 'off',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/packages/server/**', '../../server/**'],
              message: 'The web app never imports the server package.',
            },
            { group: ['ws', 'cloudflare:*', '@cloudflare/*'], message: 'Server-only modules.' },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {},
  },
  {
    files: ['**/*.config.{js,ts}'],
    rules: { 'no-restricted-exports': 'off' },
  },
  {
    files: ['src/main.ts'],
    rules: {},
  },
);
