import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import sonarjs from 'eslint-plugin-sonarjs';
import { sonarRules, unusedVarsRules } from '../../config/eslint-base.mjs';

// Business MCP workspace lint config. The root ESLint config ignores this
// workspace; this mirrors the content-manager pattern so lint-staged and
// `npm run mcp:lint` resolve the same rules from any CWD.
export default [
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'admin/business-mcp/dist/**',
      'admin/business-mcp/coverage/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: [
      '*.{js,mjs,ts,mts}',
      'src/**/*.{js,mjs,ts,mts}',
      'test/**/*.{js,mjs,ts,mts}',
      'admin/business-mcp/*.{js,mjs,ts,mts}',
      'admin/business-mcp/src/**/*.{js,mjs,ts,mts}',
      'admin/business-mcp/test/**/*.{js,mjs,ts,mts}',
    ],
    plugins: {
      sonarjs,
    },
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.es2021,
      },
    },
    rules: {
      ...unusedVarsRules,
      ...sonarRules,
    },
  },
  {
    // Registration functions are flat lists of tools; the per-tool callbacks
    // keep their own limits.
    files: ['src/tools/**/*.ts', 'admin/business-mcp/src/tools/**/*.ts'],
    rules: {
      'max-lines-per-function': 'off',
    },
  },
  {
    // Test files are table-like by design: long describe blocks, repeated
    // fixture strings and small branchy fake servers are expected.
    files: ['test/**/*.ts', 'admin/business-mcp/test/**/*.ts'],
    rules: {
      complexity: 'off',
      'max-lines-per-function': 'off',
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/no-duplicate-string': 'off',
    },
  },
];
