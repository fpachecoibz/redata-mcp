import { z } from 'zod';

import { granularitySchema, periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers about the link between the mainland and the Balearic Islands.
 */
export const balearicLinkQuerySchema = z.object({
  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in November 2011: the first day is 2011-11-01 by day and month, and 2011-01-01 by year.',
  ),

  /**
   * Size of each point.
   */
  granularity: granularitySchema.describe('Size of each point: "day", "month" or "year".'),
});
