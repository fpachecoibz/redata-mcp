import type { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';

/**
 * Size of each point of the peaks.
 */
export const peaksGranularitySchema = granularitySchema
  .exclude(['day'])
  .describe('Size of each point.');

/**
 * Size of each point of the peaks.
 */
export type PeaksGranularity = z.infer<typeof peaksGranularitySchema>;
