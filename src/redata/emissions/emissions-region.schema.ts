import type { z } from 'zod';

import { communitySchema } from '../shared/community.schema.ts';
import { regionSchema } from '../shared/region.schema.ts';
import { widerRegions } from '../shared/regions.ts';

/**
 * Part of Spain with data on its emissions: all of it, or an electricity system.
 */
export const emissionsRegionSchema = regionSchema
  .exclude(communitySchema.options, {
    error: ({ input }) =>
      communitySchema.safeParse(input).success
        ? `There is no CO2 emissions data for autonomous communities such as "${String(input)}". Use one of these regions: ${widerRegions.join(', ')}.`
        : undefined,
  })
  .describe('Part of Spain.');

/**
 * Part of Spain with data on its emissions: all of it, or an electricity system.
 */
export type EmissionsRegion = z.infer<typeof emissionsRegionSchema>;
