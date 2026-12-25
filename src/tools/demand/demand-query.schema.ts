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
      'Part of Spain. "spain", the default, is the whole country, with data by hour, day, month and year, and the only one with the hours of today. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" have the same, but their hours are published a few days late. By day, month and year, the data of all of them reaches today or a couple of days ago. The rest are autonomous communities: data by month and year only, whole about six months late and "partial" until then.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. First day by hour: 2019-01-01 for "spain" and 2011-01-01 for the rest. By day: 2011-01-01. By month and year: 1990-01-01 for "mainland", 2006-01-01 for "canary_islands" and "balearic_islands", 2007-01-01 for "spain", "ceuta" and "melilla", and 2011-01-01 for the autonomous communities. Limits: 7 days with granularity "hour", 366 days, 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: demandGranularitySchema.describe(
    'Size of each point: "hour", "day", "month" or "year".',
  ),
});
