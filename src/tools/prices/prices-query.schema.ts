import { z } from 'zod';

import { periodSchema, priceGranularitySchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers about prices.
 */
export const pricesQuerySchema = z.object({
  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. It can end tomorrow, whose prices are published today. Limits: 7 days with granularity "hour", one month with "day".',
  ),

  /**
   * Size of each point.
   */
  granularity: priceGranularitySchema.describe(
    'Size of each point: "hour", or "day" for the average of its hours.',
  ),
});
