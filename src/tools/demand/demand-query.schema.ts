import { z } from 'zod';

import { demandGranularitySchema, periodSchema, regionSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers about demand.
 */
export const demandQuerySchema = z.object({
  /**
   * Part of Spain.
   */
  region: regionSchema
    .default('spain')
    .describe(
      'Part of Spain. "spain", the default, is the whole country, with data by hour, day, month and year, and the only one with the hours of today. "canary_islands", "balearic_islands", "ceuta" and "melilla" have the same, but their hours are published a few days late. "mainland" has data by day, month and year. The rest are autonomous communities: data by month and year only, published about six months late.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 7 days with granularity "hour", 366 days, 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: demandGranularitySchema.describe(
    'Size of each point: "hour", "day", "month" or "year".',
  ),
});
