import { z } from 'zod';

import { periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers how much electricity is expected to be consumed.
 */
export const demandForecastQuerySchema = z.object({
  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time: 7 at most, since 2018-12-28. For tonight or the next hours, ask from today to tomorrow. The days that the forecast does not reach yet are listed in "missing".',
  ),
});
