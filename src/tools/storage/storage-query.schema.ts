import { z } from 'zod';

import { granularitySchema, periodSchema, regionSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers about storage.
 */
export const storageQuerySchema = z.object({
  /**
   * Part of Spain.
   */
  region: regionSchema
    .default('spain')
    .describe(
      'Part of Spain. "spain", the default, is the whole country. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" have data by day, month and year. The data of all of them reaches today or a couple of days ago, except that of batteries, about two weeks late. Autonomous communities have data by month and year only, published about four months late, and about six in the case of the exchanges of "balance".',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in 2011 by day. By month and year it starts in 2007, except in "mainland", in 1990, in "canary_islands" and "balearic_islands", in 2006, and in the autonomous communities, in 2011.',
  ),

  /**
   * Size of each point.
   */
  granularity: granularitySchema.describe('Size of each point: "day", "month" or "year".'),
});
