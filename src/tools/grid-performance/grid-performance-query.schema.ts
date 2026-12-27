import { z } from 'zod';

import {
  gridPerformanceGranularitySchema,
  gridRegionSchema,
  periodSchema,
} from '../../redata/index.ts';

/**
 * Input of the tool that answers how well the transmission grid works.
 */
export const gridPerformanceQuerySchema = z.object({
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
    'Range of days, in Madrid time: since 2015-01-01 for "spain", 2005-01-01 for "mainland", and 2006-01-01 for "canary_islands" and "balearic_islands". It must cover whole months or years, and the current one can end today. Limits: 24 months or 5 years.',
  ),

  /**
   * Size of each point.
   */
  granularity: gridPerformanceGranularitySchema.describe(
    'Size of each point. "year" has the figures of the whole year, which cannot be worked out from those of its months, except the outages and the electricity not supplied.',
  ),
});
