import { z } from 'zod';

import { gridRegionSchema } from '../shared/grid-region.schema.ts';
import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { causeInTotalSchema } from './cause-in-total.schema.ts';
import { causeOutsideTotalSchema } from './cause-outside-total.schema.ts';
import { gridPerformanceGranularitySchema } from './grid-performance-granularity.schema.ts';

/**
 * Part of the transmission grid that was out of service, and why.
 */
const unavailabilitySchema = z.object({
  /**
   * Percentage of the grid that was unavailable, absent when it has no figure.
   */
  total: z
    .number()
    .optional()
    .describe(
      'Percentage of the grid that was unavailable. The rest up to 100% was available. Absent when it has no figure.',
    ),

  /**
   * Part of `total` due to each cause, without those that have no figure.
   */
  causes: z
    .partialRecord(causeInTotalSchema, z.number())
    .describe(
      'Part of "total" due to each cause, in the same percentage of the grid. "preventive_maintenance" (which includes predictive maintenance) and "other_scheduled_work" were scheduled. "corrective_maintenance" (repairs) and "unforeseen_circumstances" were not. "unclassified" has no cause assigned. A cause that is not listed has no figure.',
    ),

  /**
   * Unavailability that `total` does not count, by cause, without those that have no figure.
   */
  causesOutsideTotal: z
    .partialRecord(causeOutsideTotalSchema, z.number())
    .describe(
      'Percentage of the grid that was unavailable for reasons that "total" does not count: force majeure, or the actions of third parties. A cause that is not listed has no figure.',
    ),
});

/**
 * How well the transmission grid of a region worked over a period.
 */
export const gridPerformanceSchema = z.object({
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
  granularity: gridPerformanceGranularitySchema,

  /**
   * Unit of `energyNotSupplied`.
   */
  energyUnit: z.literal('MWh').describe('Unit of "energyNotSupplied".'),

  /**
   * Unit of `averageInterruptionTime`.
   */
  timeUnit: z.literal('min').describe('Unit of "averageInterruptionTime": minutes.'),

  /**
   * Unit of `unavailability`.
   */
  unavailabilityUnit: z
    .literal('%')
    .describe('Unit of the figures of "unavailability": percentage of the grid.'),

  /**
   * Sum of the points, only of the figures that can be added up.
   */
  total: z
    .object({
      /**
       * Outages in all the points, absent when none has a figure.
       */
      outages: z
        .number()
        .optional()
        .describe('Outages in all the points together. Absent when there is no figure.'),

      /**
       * Electricity not supplied in all the points, absent when none has a figure.
       */
      energyNotSupplied: z
        .number()
        .optional()
        .describe(
          'Electricity not supplied in all the points together. Absent when there is no figure.',
        ),

      /**
       * Present when some of the period is not in the sums.
       */
      partial: z
        .literal(true)
        .optional()
        .describe(
          'Present when the sums lack part of the period: what "missing" lists, or a point without its figure.',
        ),
    })
    .describe(
      'Sum of the points. It has only the outages and the electricity not supplied, because the other figures cannot be added up or averaged.',
    ),

  /**
   * Performance over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        /**
         * Outages of the grid that cut the supply, absent when they have no figure.
         */
        outages: z
          .number()
          .optional()
          .describe(
            'Number of outages of the transmission grid that cut the supply. Absent when there is no figure, which is not a zero.',
          ),

        /**
         * Electricity that was not supplied because of the outages, absent when it has no figure.
         */
        energyNotSupplied: z
          .number()
          .optional()
          .describe(
            'Electricity that was not supplied because of the outages. Absent when there is no figure, which is not a zero.',
          ),

        /**
         * Electricity not supplied divided by the average power of the system, absent when it has no
         * figure.
         */
        averageInterruptionTime: z
          .number()
          .optional()
          .describe(
            'Average interruption of the supply: the electricity not supplied divided by the average power of the system. It is not the length of an outage. Absent when there is no figure, which is not a zero.',
          ),

        /**
         * Part of the grid that was out of service, absent when it has no figure.
         */
        unavailability: unavailabilitySchema
          .optional()
          .describe(
            'Part of the grid that was out of service, and why. It does not mean that anyone lost supply. Absent when there is no figure.',
          ),

        /**
         * Present when the year has months that are not published yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the year has months that are not published yet, which are in "missing": its figures cover only the others.',
          ),
      }),
    )
    .describe('Performance of the grid over time, in order. A point with no data is left out.'),

  /**
   * Parts of the period with no data.
   */
  missing: missingSchema,
});

/**
 * How well the transmission grid of a region worked over a period.
 */
export type GridPerformance = Readonly<z.infer<typeof gridPerformanceSchema>>;
