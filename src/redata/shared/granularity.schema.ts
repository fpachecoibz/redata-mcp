import { z } from 'zod';

/**
 * Size of each point.
 */
export const granularitySchema = z.enum(['day', 'month', 'year']).describe('Size of each point.');

/**
 * Size of each point.
 */
export type Granularity = z.infer<typeof granularitySchema>;
