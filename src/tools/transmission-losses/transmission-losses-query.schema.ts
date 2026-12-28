import { z } from 'zod';

import { granularitySchema, gridRegionSchema, periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers how much electricity is lost in the transmission grid.
 */
export const transmissionLossesQuerySchema = z.object({
  /**
   * Part of Spain.
   */
  region: gridRegionSchema
    .default('spain')
    .describe(
      'Part of Spain. "spain", the default, is the whole country. Ceuta, Melilla and the autonomous communities have no data on their transmission grid.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. First day: 2014-01-01 by day, and 2006-01-01 by month and year. Limits: 366 days, 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: granularitySchema.describe('Size of each point: "day", "month" or "year".'),
});
