import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/**
 * The layers of the clean-code rules: what each folder must not import.
 * @param {string} folder
 * @param {string[]} patterns
 * @param {string} reason
 */
function forbidImports(folder, patterns, reason) {
  return {
    files: [`src/${folder}/**/*.{ts,js}`],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: patterns, message: reason }] }],
    },
  };
}

export default defineConfig(
  { ignores: ['node_modules/', 'coverage/'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      complexity: ['error', 8],
      'max-depth': ['error', 3],
      'max-params': ['error', 4],
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 40, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // The few plain JavaScript files run in Node.
    files: ['**/*.js'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', setImmediate: 'readonly' },
    },
  },
  {
    // A describe block is a list of examples, not one long function.
    files: ['test/**/*.ts'],
    rules: { 'max-lines-per-function': 'off' },
  },
  forbidImports(
    'api',
    ['**/storage/**', '**/system/**'],
    'The API layer reaches data and the computer only through logic.',
  ),
  forbidImports(
    'logic',
    ['**/api/**', '**/storage/**', '**/system/**', 'fastify', '@fastify/*', 'node:*'],
    'Logic is plain functions: no HTTP, files or other outside world.',
  ),
  forbidImports(
    'storage',
    ['**/api/**', '**/system/**', 'fastify', '@fastify/*'],
    'Storage only reads and writes data.',
  ),
  forbidImports(
    'system',
    ['**/api/**', '**/storage/**', 'fastify', '@fastify/*'],
    'System only talks to the computer.',
  ),
);
