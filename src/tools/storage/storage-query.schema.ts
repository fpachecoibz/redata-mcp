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
      'Part of Spain. "spain", the default, is the whole country. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" have data by day, month and year. Autonomous communities have data by month and year only, published about four months late, without "balance", and they leave out most of the batteries installed since 2026: do not add them up or compare their batteries with those of "spain".',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: granularitySchema.describe('Size of each point: "day", "month" or "year".'),
});
