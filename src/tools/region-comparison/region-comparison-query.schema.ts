import { z } from 'zod';

import { periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that compares the regions of Spain.
 */
export const regionComparisonQuerySchema = z.object({
  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time, since 2011-01-01. It must cover whole months, 12 at most, and the current one can end today. For figures of every region that can be compared, end it about six months ago or earlier.',
  ),
});
