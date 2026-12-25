import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { regionSchema } from '../shared/region.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { storageTechnologySchema } from './storage-technology.schema.ts';

/**
 * Electricity that storage exchanged with the grid in each direction, and the net consumption.
 */
const figuresSchema = z.object({
  /**
   * Electricity that storage gave back to the grid.
   */
  delivered: z
    .number()
    .optional()
    .describe(
      'Electricity that storage gave back to the grid, as a positive number. It is not new generation. Absent when there is no figure, which is not a zero.',
    ),

  /**
   * Electricity that storage took from the grid.
   */
  consumed: z
    .number()
    .optional()
    .describe(
      'Electricity taken from the grid to pump water or charge batteries, as a positive number. Absent when there is no figure, which is not a zero.',
    ),

  /**
   * `consumed` minus `delivered`.
   */
  netConsumed: z
    .number()
    .optional()
    .describe(
      '"consumed" minus "delivered". Positive: storage took more than it gave back, which is the usual case. Negative: it gave back more. It is not a measure of losses. Absent when either of them is.',
    ),
});

/**
 * Electricity that storage gave back to the grid and took from it in a region over a period.
 */
export const storageSchema = z.object({
  /**
   * Part of Spain where the storage is.
   */
  region: regionSchema,

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: granularitySchema,

  /**
   * Unit of all the figures.
   */
  unit: z.literal('MWh').describe('Unit of all the figures.'),

  /**
   * Sum of the points.
   */
  total: figuresSchema.describe(
    'Pumped hydro and batteries together, in all the points. It does not include what is in "missing".',
  ),

  /**
   * Sum of the points of each technology.
   */
  technologies: z
    .partialRecord(storageTechnologySchema, figuresSchema)
    .describe(
      'Figures of each technology in all the points together: "pumped_hydro" are the plants that pump water up to generate with it later. A technology that is not listed has no figures in the period: see "missing".',
    ),

  /**
   * Generation, net imports and demand of the whole period, absent in the autonomous communities.
   */
  balance: z
    .object({
      /**
       * Electricity generated, without what storage delivered.
       */
      generation: z
        .number()
        .describe('Electricity generated. It does not include what storage delivered.'),

      /**
       * Electricity that entered the region minus the one that left it.
       */
      netImports: z
        .number()
        .optional()
        .describe(
          'Electricity that entered the region minus the electricity that left it, through its links with other countries and, for "mainland" and "balearic_islands", through the link between them. Positive: more entered than left. Absent when the region has no links, or there is no figure for part of the period.',
        ),

      /**
       * Electricity consumed, without what storage took from the grid.
       */
      demand: z
        .number()
        .optional()
        .describe(
          'Electricity demand. It does not include what storage took from the grid. Absent when there is no figure for part of the period.',
        ),
    })
    .optional()
    .describe(
      'Why generation does not match demand, in the days of the period published so far: demand = generation + total.delivered - total.consumed + netImports, leaving out the figures that "total" does not have and, in "canary_islands", "ceuta" and "melilla", which have no links, "netImports". In any other region without "netImports", the sum cannot be made for that period: use a later "start". It can differ slightly for recent days. Absent for autonomous communities. "netImports" can differ from get_exchanges in recent months, which are revised.',
    ),

  /**
   * Storage over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        ...figuresSchema.shape,

        /**
         * Figures of the point by technology, present when the period has 31 points or fewer.
         */
        technologies: z
          .partialRecord(storageTechnologySchema, figuresSchema)
          .optional()
          .describe(
            'Figures of each technology in the point. Present when the period has 31 points or fewer. A technology with no figures in the point is left out.',
          ),

        /**
         * Present when the figures of the point are not complete yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the figures of the point are not complete yet: some of its days are not published, which "missing" lists, or its battery figures are of a month that is still open, and what they delivered can be far below the final figure. Its figures, and those of the whole period, will change.',
          ),
      }),
    )
    .describe('Storage over time, in order. A point with no storage figures is left out.'),

  /**
   * Parts of the period with no data.
   */
  missing: z
    .array(
      z.object({
        /**
         * Technology whose data is missing.
         */
        technology: storageTechnologySchema.describe('Technology whose data is missing.'),

        /**
         * Figure that is missing.
         */
        flow: z
          .enum(['delivered', 'consumed', 'both'])
          .describe('Figure that is missing: "delivered", "consumed" or "both".'),

        ...periodSchema.shape,

        /**
         * Why it is missing.
         */
        reason: z
          .enum(['not_published_yet', 'no_data'])
          .describe(
            'Why it is missing. "not_published_yet": the days are recent or still to come. "no_data": there is no figure for those days, because the region has no such storage or its figure was not published, which is not the same as a zero.',
          ),
      }),
    )
    .describe(
      'Parts of the period with no data, for each technology. Empty when nothing is missing.',
    ),
});

/**
 * Electricity that storage gave back to the grid and took from it in a region over a period.
 */
export type Storage = Readonly<z.infer<typeof storageSchema>>;
