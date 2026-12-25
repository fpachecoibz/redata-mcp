import { z } from 'zod';

import { emissionsRegionSchema, granularitySchema, periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers about emissions.
 */
export const emissionsQuerySchema = z.object({
  /**
   * Part of Spain.
   */
  region: emissionsRegionSchema
    .default('spain')
    .describe(
      'Part of Spain. "spain", the default, is the whole country. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" are its electricity systems. There is no data for autonomous communities.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in 2011 by day. By month and year it starts in 2007, except in "mainland", in 1990, and in "canary_islands" and "balearic_islands", in 2006.',
  ),

  /**
   * Size of each point.
   */
  granularity: granularitySchema.describe('Size of each point: "day", "month" or "year".'),
});
