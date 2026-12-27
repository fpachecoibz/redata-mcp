import { z } from 'zod';

import { adjustmentServicesGranularitySchema, periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers which adjustment services are used, how much and at what price.
 */
export const adjustmentServicesQuerySchema = z.object({
  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time, since 2014-01-01. It must cover whole months with granularity "month" and whole years with "year". It can include the current month or year, which have the data published so far. Limits: 24 months or 3 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: adjustmentServicesGranularitySchema.describe(
    'Size of each point: "month" or "year".',
  ),
});
