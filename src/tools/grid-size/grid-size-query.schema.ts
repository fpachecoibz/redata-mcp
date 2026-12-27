import { z } from 'zod';

import { gridRegionSchema, periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers how many kilometers of lines the transmission grid has.
 */
export const gridSizeQuerySchema = z.object({
  /**
   * Part of Spain.
   */
  region: gridRegionSchema
    .default('spain')
    .describe(
      'Part of Spain. "spain", the default, is the whole country. Ceuta, Melilla and the autonomous communities have no data on their transmission grid.',
    ),

  /**
   * Range of days, in Madrid time.
   */
  period: periodSchema.describe(
    'Range of days, in Madrid time, since 2005-01-01. It must cover whole years, and the current one can end today. It has no maximum length.',
  ),
});
