import { z } from 'zod';

import { communitySchema } from './community.schema.ts';

const leftOutOfCommunitiesForDailyData = [
  'canary_islands',
  'balearic_islands',
  'ceuta',
  'melilla',
] as const;

/**
 * Electricity system: a part of the grid that is balanced on its own.
 */
const systemSchema = z.enum(['mainland', ...leftOutOfCommunitiesForDailyData]);

/**
 * Part of Spain.
 */
export const regionSchema = z
  .enum(['spain', ...systemSchema.options, ...communitySchema.options])
  .describe('Part of Spain.');

/**
 * Part of Spain.
 */
export type Region = z.infer<typeof regionSchema>;
