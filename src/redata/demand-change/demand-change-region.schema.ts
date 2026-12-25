import type { z } from 'zod';

import { regionSchema } from '../shared/region.schema.ts';

const regionsWithCauses = ['spain', 'mainland', 'canary_islands', 'balearic_islands'] as const;

/**
 * Part of Spain with data on why its demand changes.
 */
export const demandChangeRegionSchema = regionSchema
  .extract(regionsWithCauses, {
    error: ({ input }) =>
      regionSchema.safeParse(input).success
        ? `There is no data on why demand changed in "${String(input)}". Use one of these regions: ${regionsWithCauses.join(', ')}. get_demand has the consumption of "${String(input)}", but not the causes of its changes.`
        : undefined,
  })
  .describe('Part of Spain.');

/**
 * Part of Spain with data on why its demand changes.
 */
export type DemandChangeRegion = z.infer<typeof demandChangeRegionSchema>;
