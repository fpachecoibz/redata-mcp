import type { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';

/**
 * Size of each point of the demand of businesses.
 */
export const businessDemandGranularitySchema = granularitySchema
  .exclude(['day'])
  .describe('Size of each point.');

/**
 * Size of each point of the demand of businesses.
 */
export type BusinessDemandGranularity = z.infer<typeof businessDemandGranularitySchema>;
