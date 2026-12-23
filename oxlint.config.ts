import { defineConfig } from 'oxlint';

/**
 * Keeps Bun modules out of the published package.
 */
const bunModules = {
  group: ['bun', 'bun:*'],
  message: 'The published package runs on Node.js. Use Node.js or web standard APIs.',
};

/**
 * Keeps the files of the gateway private to it.
 */
const gatewayInternals = {
  group: ['**/redata/**', '!**/redata/index.ts'],
  message: 'Import the gateway from src/redata/index.ts.',
};

/**
 * Keeps the gateway independent of MCP and of the modules that use it.
 */
const gatewayCallers = {
  group: ['@modelcontextprotocol/**', '**/tools/**', '**/server.ts'],
  message: 'The gateway knows nothing of MCP, the tools or the server.',
};

/**
 * Keeps the tools independent of the server that registers them.
 */
const toolCallers = {
  group: ['**/server.ts'],
  message: 'The server imports the tools, not the other way around.',
};

/**
 * Oxlint config.
 */
export default defineConfig({
  categories: {
    correctness: 'error',
    perf: 'error',
    suspicious: 'error',
  },
  options: {
    reportUnusedDisableDirectives: 'error',
    typeAware: true,
  },
  overrides: [
    {
      files: ['src/**/*.ts'],
      rules: {
        'import/no-default-export': 'error',
        'no-restricted-globals': ['error', 'Bun'],
        'no-restricted-imports': ['error', { patterns: [bunModules, gatewayInternals] }],
      },
    },
    {
      files: ['src/tools/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          { patterns: [bunModules, gatewayInternals, toolCallers] },
        ],
      },
    },
    {
      files: ['src/redata/**/*.ts'],
      rules: {
        'no-restricted-imports': ['error', { patterns: [bunModules, gatewayCallers] }],
      },
    },
    {
      files: ['src/**/*.test.ts'],
      rules: {
        'no-restricted-globals': 'off',
        'no-restricted-imports': ['error', { patterns: [gatewayInternals] }],
      },
    },
    {
      files: ['src/redata/**/*.test.ts'],
      rules: {
        'no-restricted-imports': ['error', { patterns: [gatewayCallers] }],
      },
    },
  ],
  plugins: ['eslint', 'import', 'jsdoc', 'node', 'oxc', 'promise', 'typescript', 'unicorn'],
  rules: {
    'func-style': ['error', 'expression'],
    'jsdoc/require-hyphen-before-param-description': 'error',
    'jsdoc/require-param': 'error',
    'jsdoc/require-param-description': 'error',
    'jsdoc/require-returns': 'error',
    'jsdoc/require-returns-description': 'error',
    'jsdoc/require-throws-description': 'error',
    'no-console': [
      'error',
      {
        allow: ['error', 'warn'],
      },
    ],
    'typescript/consistent-type-definitions': ['error', 'type'],
    'unicorn/filename-case': ['error', { case: 'kebabCase' }],
  },
});
