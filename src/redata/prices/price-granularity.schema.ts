import { z } from 'zod';

/**
 * Size of each point of the prices.
 */
export const priceGranularitySchema = z.enum(['hour', 'day']).describe('Size of each point.');

/**
 * Size of each point of the prices.
 */
export type PriceGranularity = z.infer<typeof priceGranularitySchema>;
