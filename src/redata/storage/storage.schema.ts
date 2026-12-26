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
   * Electricity that storage took from the grid minus the one it gave back.
   */
  netConsumed: z
    .number()
    .optional()
    .describe(
      'Electricity that storage took from the grid minus the electricity it gave back. Positive: it took more, which is the usual case. Negative: it gave back more. It is not a measure of losses. For all the storage together it has its own figure, also when "delivered" or "consumed" is absent. For one technology, it is absent when either of them is.',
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
   * Generation, net imports and demand of the whole period.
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
          'Electricity that entered the region minus the electricity that left it: through its links with other countries, through the link between them for "mainland" and "balearic_islands", and with the rest of Spain and abroad for autonomous communities. Positive: more entered than left. Absent when there is no figure, such as in "canary_islands", "ceuta" and "melilla", which have no links.',
        ),

      /**
       * Electricity consumed, without what storage took from the grid.
       */
      demand: z
        .number()
        .optional()
        .describe(
          'Electricity demand. It does not include what storage took from the grid. Absent when there is no figure.',
        ),

      /**
       * Present when the figures of the balance are not whole yet.
       */
      partial: z
        .literal(true)
        .optional()
        .describe(
          'Present when the balance is not whole: some days are not published yet or were not over at the last update, some point has no demand, or an autonomous community has months without exchanges, whose demand does not include them yet. The figures only cover the data there is.',
        ),
    })
    .describe(
      'Why generation does not match demand, in the days of the period published so far: demand = generation - total.netConsumed + netImports, leaving out the figures that are absent.',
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
            'Present when the figures of the point are not complete yet: some of its days are not published, which "missing" lists, or were not over at the last update. Its figures, and those of the whole period, will change.',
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
