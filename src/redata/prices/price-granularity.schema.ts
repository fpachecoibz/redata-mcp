import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';

/**
 * Size of each point of the prices.
 */
export const priceGranularitySchema = z
  .enum(['quarter_hour', 'hour', ...granularitySchema.options])
  .describe('Size of each point.');

/**
 * Size of each point of the prices.
 */
export type PriceGranularity = z.infer<typeof priceGranularitySchema>;
