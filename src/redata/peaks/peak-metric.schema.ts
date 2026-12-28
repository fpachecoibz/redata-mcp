import { z } from 'zod';

/**
 * What a peak is the highest value of.
 */
export const peakMetricSchema = z
  .enum(['demand', 'renewable_generation', 'emission_free_generation'])
  .describe('What the peaks are the highest values of.');

/**
 * What a peak is the highest value of.
 */
export type PeakMetric = z.infer<typeof peakMetricSchema>;
