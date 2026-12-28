import { z } from 'zod';

import { generationGranularitySchema, periodSchema, regionSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers about generation.
 */
export const generationQuerySchema = z.object({
  /**
   * Part of Spain.
   */
  region: regionSchema
    .default('spain')
    .describe(
      'Part of Spain. "spain", the default, is the whole country. "spain" and "mainland" have data by hour, day, month and year. "canary_islands", "balearic_islands", "ceuta" and "melilla" have it by day, month and year. The rest are autonomous communities: data by month and year only, published a few months late.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. The first day by hour is 2014-01-01. Limits: 7 days with granularity "hour", 366 days, 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: generationGranularitySchema.describe(
    'Size of each point: "hour", "day", "month" or "year".',
  ),
});
