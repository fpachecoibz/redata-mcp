import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';

/**
 * Size of each point of the demand.
 */
export const demandGranularitySchema = z
  .enum(['hour', ...granularitySchema.options])
  .describe('Size of each point.');

/**
 * Size of each point of the demand.
 */
export type DemandGranularity = z.infer<typeof demandGranularitySchema>;
