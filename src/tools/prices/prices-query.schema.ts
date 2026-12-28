import { z } from 'zod';

import { periodSchema, priceGranularitySchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers about prices.
 */
export const pricesQuerySchema = z.object({
  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time. It can end tomorrow, whose prices are published today. With granularity "month" or "year" it must start on the first day of a month or a year, and it can end on any day. Limits: 2 days with granularity "quarter_hour", 7 days with "hour", one month with "day", 24 months or 5 years. The spot price starts on 2014-01-01, or on 2025-01-01 with "quarter_hour", and the PVPC on 2021-06-01.',
  ),

  /**
   * Size of each point.
   */
  granularity: priceGranularitySchema.describe(
    'Size of each point: "hour", or "day", "month" or "year" for the average of their hours. "quarter_hour" is only for the spot price of each 15 minutes, and has no PVPC: use "hour" for it, and unless the question is about quarters.',
  ),
});
