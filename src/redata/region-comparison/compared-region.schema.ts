import type { z } from 'zod';

import { regionSchema } from '../shared/region.schema.ts';

/**
 * Part of Spain that is compared with the others, none of which contains another.
 */
export const comparedRegionSchema = regionSchema
  .exclude(['spain', 'mainland'])
  .describe('Part of Spain.');

/**
 * Part of Spain that is compared with the others, none of which contains another.
 */
export type ComparedRegion = z.infer<typeof comparedRegionSchema>;
