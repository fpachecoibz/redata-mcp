import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';

/**
 * Size of each point of the generation.
 */
export const generationGranularitySchema = z
  .enum(['hour', ...granularitySchema.options])
  .describe('Size of each point.');

/**
 * Size of each point of the generation.
 */
export type GenerationGranularity = z.infer<typeof generationGranularitySchema>;
