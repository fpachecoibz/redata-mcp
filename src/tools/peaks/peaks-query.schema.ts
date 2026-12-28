import { z } from 'zod';

import { peakMetricSchema, peaksRegionSchema, periodSchema } from '../../redata/index.ts';

/**
 * Input of the tool that answers about peaks and records.
 */
export const peaksQuerySchema = z.object({
  /**
   * What the peaks are the highest values of.
   */
  metric: peakMetricSchema.describe(
    'What to look for the highest value of: "demand", the electricity consumed; "renewable_generation", the electricity generated from renewable sources; or "emission_free_generation", the electricity generated without emitting CO2, which is the renewable one and nuclear.',
  ),

  /**
   * Part of Spain.
   */
  region: peaksRegionSchema
    .default('spain')
    .describe(
      'Part of Spain. "spain", the default, is the whole country. "mainland", "canary_islands", "balearic_islands", "ceuta" and "melilla" are its electricity systems. There is no data for autonomous communities.',
    ),

  /**
   * Range of days, in Madrid time, absent for the all-time record.
   */
  period: periodSchema
    .optional()
    .describe(
      'Range of days to look for the peak in, in Madrid time. Leave it out for the all-time record. It must cover whole months, and the current one can end today. It can start on 2011-01-01 at the earliest, or on 2014-01-01 for "emission_free_generation", and have 24 months at most.',
    ),
});
