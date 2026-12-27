import { z } from 'zod';

import { gridRegionSchema } from '../shared/grid-region.schema.ts';
import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { lineVoltageSchema } from './line-voltage.schema.ts';

/**
 * How many kilometers of lines the transmission grid of a region has over a period.
 */
export const gridSizeSchema = z.object({
  /**
   * Part of Spain where the grid is.
   */
  region: gridRegionSchema,

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point, which is always a year.
   */
  granularity: z
    .literal('year')
    .describe('Size of each point: there is only one figure per year, with no monthly detail.'),

  /**
   * Unit of all the lengths.
   */
  unit: z.literal('km').describe('Unit of all the lengths: kilometers of circuit.'),

  /**
   * Difference between the first and the last year with data, absent when there is only one.
   */
  growth: z
    .object({
      /**
       * Kilometers that the grid grew, absent when it cannot be calculated.
       */
      length: z
        .number()
        .optional()
        .describe(
          'Kilometers that the grid grew, negative when it shrank. Absent when either year has no figure of some voltage.',
        ),

      /**
       * Growth as a percentage of the length in the first year, absent when it cannot be calculated.
       */
      percentage: z
        .number()
        .optional()
        .describe(
          'The same growth, in % of the length in the first year. Absent when "length" is.',
        ),

      /**
       * Kilometers that the lines of each voltage grew, without those that cannot be calculated.
       */
      voltages: z
        .partialRecord(lineVoltageSchema, z.number())
        .describe(
          'Kilometers that the lines of each voltage grew, negative when they shrank. A voltage that is not listed has no figure in one of the two years.',
        ),
    })
    .optional()
    .describe(
      'Difference between the first and the last year of the period with data. Absent when there is only one.',
    ),

  /**
   * Length of the grid over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the year, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        /**
         * Length of all the lines, absent when some voltage has no figure.
         */
        length: z
          .number()
          .optional()
          .describe(
            'Length of all the lines at the end of the year, or the latest one published when it is "partial". Absent when some voltage has no figure.',
          ),

        /**
         * Length of the lines of each voltage, without those that have no figure.
         */
        voltages: z
          .partialRecord(lineVoltageSchema, z.number())
          .describe(
            'Length of the lines of each voltage: 400 kV, 220 kV, and 132 kV or less. They add up to "length". A voltage that is not listed has no figure, which is not a zero.',
          ),

        /**
         * Present when the year has months that are not published yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the year has months that are not published yet, such as the current one: its length is the latest one published, and it can change.',
          ),
      }),
    )
    .describe('Length of the grid over time, in order. A year with no data is left out.'),

  /**
   * Years of the period with no data.
   */
  missing: missingSchema.describe(
    'Years of the period with no figure, such as those still to come. Empty when nothing is missing.',
  ),
});

/**
 * How many kilometers of lines the transmission grid of a region has over a period.
 */
export type GridSize = Readonly<z.infer<typeof gridSizeSchema>>;
