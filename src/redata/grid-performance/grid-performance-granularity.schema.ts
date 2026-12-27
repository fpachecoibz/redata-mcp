import type { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';

/**
 * Size of each point of the performance of the transmission grid.
 */
export const gridPerformanceGranularitySchema = granularitySchema
  .exclude(['day'])
  .describe('Size of each point.');

/**
 * Size of each point of the performance of the transmission grid.
 */
export type GridPerformanceGranularity = z.infer<typeof gridPerformanceGranularitySchema>;
