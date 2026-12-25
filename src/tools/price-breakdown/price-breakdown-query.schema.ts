import { z } from 'zod';

import { periodSchema, priceBreakdownGranularitySchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers what the final price of electricity is made of.
 */
export const priceBreakdownQuerySchema = z.object({
  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time, since 2014-01-01. It must cover whole months with granularity "month" and whole years with "year". It can include the current month or year, but only the months already published have data. Limits: 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: priceBreakdownGranularitySchema.describe('Size of each point: "month" or "year".'),
});
