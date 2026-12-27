import type { z } from 'zod';

import { communitySchema } from './community.schema.ts';
import { regionSchema } from './region.schema.ts';

const regionsWithGridData = ['spain', 'mainland', 'canary_islands', 'balearic_islands'] as const;

/**
 * Part of Spain with data on its transmission grid.
 */
export const gridRegionSchema = regionSchema
  .extract(regionsWithGridData, {
    error: ({ input }) => {
      if (!regionSchema.safeParse(input).success) {
        return undefined;
      }

      const noData = `There is no data on the transmission grid of "${String(input)}". Use one of these regions: ${regionsWithGridData.join(', ')}.`;

      return communitySchema.safeParse(input).success
        ? `${noData} "mainland" includes "${String(input)}".`
        : noData;
    },
  })
  .describe('Part of Spain.');

/**
 * Part of Spain with data on its transmission grid.
 */
export type GridRegion = z.infer<typeof gridRegionSchema>;
