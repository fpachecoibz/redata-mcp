import type { Configuration } from 'lint-staged';

/**
 * Lint-staged config.
 */
export default {
  '!(*.ts)': 'oxfmt --no-error-on-unmatched-pattern',
  '*.ts': ['oxlint --fix', 'oxfmt'],
} satisfies Configuration;
