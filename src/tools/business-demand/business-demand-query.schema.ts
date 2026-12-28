import { z } from 'zod';

import { businessDemandGranularitySchema, periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers whether businesses consume more or less electricity.
 */
export const businessDemandQuerySchema = z.object({
  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time, since 2011-01-01 by month and since 2012-01-01 by year. It must cover whole months or years, and the current one can end today. Limits: 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: businessDemandGranularitySchema.describe(
    'Size of each point: "month", each month on the same month a year earlier, or "year", each year on the one before. The year in progress is compared up to its last month with data.',
  ),
});
