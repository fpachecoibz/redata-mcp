import type { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';

/**
 * Size of each point of the change in demand.
 */
export const demandChangeGranularitySchema = granularitySchema
  .exclude(['day'])
  .describe('Size of each point.');

/**
 * Size of each point of the change in demand.
 */
export type DemandChangeGranularity = z.infer<typeof demandChangeGranularitySchema>;
