import { defineConfig } from 'oxfmt';

/**
 * Oxfmt config.
 */
export default defineConfig({
  ignorePatterns: ['CHANGELOG.md'],
  singleQuote: true,
  sortImports: {
    groups: ['builtin', 'external', ['parent', 'sibling', 'index']],
    newlinesBetween: true,
  },
  sortPackageJson: {
    sortScripts: true,
  },
});
