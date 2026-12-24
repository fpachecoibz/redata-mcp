import { z } from 'zod';

import { countryOrAllSchema, granularitySchema, periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers about exchanges.
 */
export const exchangesQuerySchema = z.object({
  /**
   * Country on the other side of the border, or all of them.
   */
  country: countryOrAllSchema
    .default('all')
    .describe(
      'Country on the other side of the border. "all", the default, gives the total of Spain and each country, so one call is enough to compare them.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in 2011 by day, and in 1990 by month and year.',
  ),

  /**
   * Size of each point.
   */
  granularity: granularitySchema.describe('Size of each point: "day", "month" or "year".'),
});
