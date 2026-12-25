import { z } from 'zod';

import {
  demandChangeGranularitySchema,
  demandChangeRegionSchema,
  periodSchema,
} from '../../redata/index.ts';

/**
 * Input of the tool that answers why demand went up or down.
 */
export const demandChangeQuerySchema = z.object({
  /**
   * Part of Spain.
   */
  region: demandChangeRegionSchema
    .default('spain')
    .describe(
      'Part of Spain. "spain", the default, is the whole country. Ceuta, Melilla and the autonomous communities have no data on why their demand changes.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time, since 2012-01-01 with granularity "month" and since 2011-01-01 with "year". It must cover whole months or years, and the current one can end today, but only the months already published have data: each one is published a few days after it ends. Limits: 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: demandChangeGranularitySchema.describe(
    'Size of each point: "month", each month on the same month a year earlier, or "year", each year on the one before. The year in progress is compared up to its last month published.',
  ),
});
