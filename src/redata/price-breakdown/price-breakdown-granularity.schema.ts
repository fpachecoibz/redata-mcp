import type { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';

/**
 * Size of each point of the price breakdown.
 */
export const priceBreakdownGranularitySchema = granularitySchema
  .exclude(['day'])
  .describe('Size of each point.');

/**
 * Size of each point of the price breakdown.
 */
export type PriceBreakdownGranularity = z.infer<typeof priceBreakdownGranularitySchema>;
