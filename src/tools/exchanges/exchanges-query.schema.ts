import { z } from 'zod';

import {
  countryOrAllSchema,
  exchangeKindSchema,
  granularitySchema,
  lineOrAllSchema,
  periodSchema,
} from '../../redata/index.ts';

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
   * What the figures measure.
   */
  kind: exchangeKindSchema
    .default('physical')
    .describe(
      'What the figures measure. "physical", the default: electricity that crossed the border, for how much really flowed. "scheduled": electricity that was agreed to be exchanged, for what was bought, sold or planned. Scheduled data starts in 2014 and reaches today.',
    ),

  /**
   * Power line that crosses the border, or all those with the country.
   */
  line: lineOrAllSchema
    .optional()
    .describe(
      'Power line across the border, named after the places at its ends, the one in Spain first. "all" adds the total of each line of the country in "country", which is required then. With one line, the whole answer is about it, and "country" can be left out. Only for "physical". Leave it out when the question is not about lines.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. With granularity "month" or "year" it must cover whole months or years, and the current one can end today. Limits: 366 days, 24 months or 5 years. Data starts in 2011 by day, and in 1990 by month and year. Scheduled exchanges start in 2014.',
  ),

  /**
   * Size of each point.
   */
  granularity: granularitySchema.describe('Size of each point: "day", "month" or "year".'),
});
