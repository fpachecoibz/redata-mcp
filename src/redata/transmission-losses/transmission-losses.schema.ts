import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';
import { gridRegionSchema } from '../shared/grid-region.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { gridSystemSchema } from './grid-system.schema.ts';

const percentageSchema = z
  .number()
  .describe(
    'Losses as a percentage of the demand, so 2.1 is 2.1%. It compares only the days and the parts of the region that have both figures. Absent when there is no demand to compare with.',
  );

/**
 * Electricity lost in the transmission grid of a region over a period.
 */
export const transmissionLossesSchema = z.object({
  /**
   * Part of Spain where the grid is.
   */
  region: gridRegionSchema,

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: granularitySchema,

  /**
   * Unit of every `losses`.
   */
  unit: z.literal('MWh').describe('Unit of every "losses".'),

  /**
   * Sum of the points.
   */
  total: z
    .object({
      /**
       * Electricity lost in all the points together.
       */
      losses: z.number().describe('Electricity lost in all the points together.'),

      /**
       * Losses as a percentage of the demand, absent when there is no demand to compare with.
       */
      percentage: percentageSchema.optional(),

      /**
       * Present when some of the period is not in the sum.
       */
      partial: z
        .literal(true)
        .optional()
        .describe(
          'Present when the sum lacks part of the period: what "missing" lists, or the rest of a point in progress.',
        ),
    })
    .describe('Losses of the period: the sum of the points.'),

  /**
   * Point with the highest losses, absent when none is complete.
   */
  max: z
    .object({
      /**
       * Start of the point, in ISO 8601 with the Madrid offset.
       */
      time: timeSchema,

      /**
       * Electricity lost in the point.
       */
      losses: z.number().describe('Electricity lost in the point.'),

      /**
       * Losses as a percentage of the demand, absent when there is no demand to compare with.
       */
      percentage: percentageSchema.optional(),
    })
    .optional()
    .describe(
      'Point with the most electricity lost, in MWh, without those that are partial. The first one if several tie. Absent when all are partial.',
    ),

  /**
   * Losses over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        /**
         * Electricity lost in the point.
         */
        losses: z.number().describe('Electricity lost in the point.'),

        /**
         * Losses as a percentage of the demand, absent when there is no demand to compare with.
         */
        percentage: percentageSchema.optional(),

        /**
         * Present when the point does not have all its data.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the point does not have all its data: it is in progress, or "missing" lists some of its days. Its losses only cover the data there is, so do not compare them with those of a whole point.',
          ),
      }),
    )
    .describe('Losses over time, in order. A point with no losses published is left out.'),

  /**
   * Days with no losses published, by the part of the region that lacks them.
   */
  missing: z
    .array(
      z.object({
        /**
         * Part of the region with no losses published on those days.
         */
        region: gridSystemSchema.describe(
          'Part of the region with no losses published on those days. For "spain", each part that lacks them has its own entry.',
        ),

        ...periodSchema.shape,
      }),
    )
    .describe(
      'Days with no losses published, such as future dates or those not published yet, by region and in order. The figures do not include them. Empty when nothing is missing.',
    ),
});

/**
 * Electricity lost in the transmission grid of a region over a period.
 */
export type TransmissionLosses = Readonly<z.infer<typeof transmissionLossesSchema>>;
