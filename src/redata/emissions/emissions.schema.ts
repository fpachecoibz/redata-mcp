import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { emissionsRegionSchema } from './emissions-region.schema.ts';
import { emittingTechnologySchema } from './emitting-technology.schema.ts';

/**
 * CO2 emitted by generating electricity in a region over a period.
 */
export const emissionsSchema = z.object({
  /**
   * Part of Spain that emitted it.
   */
  region: emissionsRegionSchema,

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: granularitySchema,

  /**
   * Unit of `total` and of the emissions of each technology.
   */
  unit: z
    .literal('tCO2 eq.')
    .describe('Unit of "total" and of the emissions of each technology: tonnes of CO2 equivalent.'),

  /**
   * Unit of `intensity`.
   */
  intensityUnit: z
    .literal('tCO2 eq./MWh')
    .describe('Unit of "intensity": tonnes of CO2 equivalent per MWh generated.'),

  /**
   * Sum of the points.
   */
  total: z
    .number()
    .describe(
      'CO2 emitted in all the points together. It can already include the emissions of the days in "missing" or not, so it can be higher than the sum of "technologies".',
    ),

  /**
   * Emissions per MWh generated in all the points together.
   */
  intensity: z
    .number()
    .optional()
    .describe(
      'CO2 emitted per MWh generated in all the points together, counting the generation of every technology, also those that do not emit. Like "total", it can already include the emissions of the days in "missing" or not. Absent when there is no generation.',
    ),

  /**
   * Sum of the points by technology, without those that have no data.
   */
  technologies: z
    .partialRecord(
      emittingTechnologySchema,
      z.object({
        /**
         * CO2 that the technology emitted.
         */
        emissions: z.number().describe('CO2 that the technology emitted.'),

        /**
         * Share of `total`, from 0 to 100.
         */
        percentage: z
          .number()
          .describe('Share of "total" that comes from the technology, from 0 to 100.'),
      }),
    )
    .describe(
      'CO2 emitted by each technology in all the points together. A technology that is not listed emitted nothing, or is in "missing".',
    ),

  /**
   * Emissions over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        /**
         * CO2 emitted in the point.
         */
        total: z.number().describe('CO2 emitted in the point.'),

        /**
         * Emissions per MWh generated in the point.
         */
        intensity: z
          .number()
          .optional()
          .describe(
            'CO2 emitted per MWh generated in the point. Absent when there is no generation.',
          ),

        /**
         * CO2 emitted in the point by technology, present when the period has 31 points or fewer.
         */
        technologies: z
          .partialRecord(emittingTechnologySchema, z.number())
          .optional()
          .describe(
            'CO2 emitted by each technology in the point. Present when the period has 31 points or fewer.',
          ),

        /**
         * Present when the point does not have all its data.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the point does not have all its data, such as the current month: it has days still to come, not published yet or not over at the last update, or days that "missing" lists. Its total and its intensity may not include everything emitted in it.',
          ),
      }),
    )
    .describe('Emissions over time, in order. A point with no emissions data is left out.'),

  /**
   * Days with no emissions figure, of a technology or of any of them.
   */
  missing: z
    .array(
      z.object({
        /**
         * Technology whose emissions are missing, or all of them.
         */
        technology: z
          .enum(['all', ...emittingTechnologySchema.options])
          .describe('Technology whose emissions are missing, or "all" of them.'),

        ...periodSchema.shape,
      }),
    )
    .describe(
      'Days with no emissions figure, in order of start: those still to come or not published yet, or those of a technology that generated electricity and has no emissions. The last 60 days are looked up in the daily data, also by month or year, so the figures of a month or a year can already include them. Empty when nothing is missing.',
    ),
});

/**
 * CO2 emitted by generating electricity in a region over a period.
 */
export type Emissions = Readonly<z.infer<typeof emissionsSchema>>;
