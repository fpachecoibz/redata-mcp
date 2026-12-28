import { z } from 'zod';

import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { peakMetricSchema } from './peak-metric.schema.ts';
import { peaksGranularitySchema } from './peaks-granularity.schema.ts';
import { peaksRegionSchema } from './peaks-region.schema.ts';

const winterDescription =
  'All-time record of the months from October to May. Only without a period.';

const summerDescription =
  'All-time record of the months from June to September. Only without a period.';

const winterDayDescription =
  'All-time record of the months from October to May. Only without a period, and not for emission-free generation, which has none.';

const summerDayDescription =
  'All-time record of the months from June to September. Only without a period, and not for emission-free generation, which has none.';

/**
 * Moment with the highest power.
 */
const highestPowerSchema = z.object({
  /**
   * Moment of the peak, in ISO 8601 with the Madrid offset.
   */
  time: timeSchema.describe(
    'Moment of the peak, to the minute, in ISO 8601 with the Madrid offset.',
  ),

  /**
   * Power being consumed at that moment.
   */
  power: z
    .number()
    .describe('Power being consumed at that moment. It is a rate, not an amount of energy.'),
});

/**
 * Hour with the most electricity.
 */
const highestHourSchema = z.object({
  /**
   * Start of the hour, in ISO 8601 with the Madrid offset.
   */
  time: timeSchema.describe('Start of the hour, in ISO 8601 with the Madrid offset.'),

  /**
   * Electricity consumed in that hour.
   */
  energy: z.number().describe('Electricity consumed in that hour.'),
});

/**
 * Day with the most electricity.
 */
const highestDaySchema = z.object({
  /**
   * Start of the day, in ISO 8601 with the Madrid offset.
   */
  time: timeSchema.describe('Start of the day, in ISO 8601 with the Madrid offset.'),

  /**
   * Electricity consumed in that day, or generated from renewable sources or without emitting CO2.
   */
  energy: z
    .number()
    .describe(
      'Electricity consumed in that day, or generated in it from renewable sources or without emitting CO2, according to "metric".',
    ),
});

/**
 * When the demand, the renewable generation or the emission-free generation of a region was at its
 * highest.
 */
export const peaksSchema = z.object({
  /**
   * What the peaks are the highest values of.
   */
  metric: peakMetricSchema,

  /**
   * Part of Spain asked for.
   */
  region: peaksRegionSchema.describe(
    'Part of Spain asked for. Each peak says which one it is about.',
  ),

  /**
   * Range of days asked for, absent for the all-time record.
   */
  period: periodSchema
    .optional()
    .describe(
      'Range of days asked for, in Madrid time. Absent when the peaks are all-time records.',
    ),

  /**
   * Size of each point, absent when it was not asked for.
   */
  granularity: peaksGranularitySchema
    .optional()
    .describe('Size of each point. Only when it was asked for.'),

  /**
   * What the figures of demand measure, absent for the other metrics.
   */
  basis: z
    .literal('metered')
    .optional()
    .describe(
      'What the figures of demand measure. "metered": electricity taken from the grid, once metered. Only compare figures with the same basis. Only for demand.',
    ),

  /**
   * Highest instantaneous power, absent when the region does not have it.
   */
  power: highestPowerSchema
    .extend({
      /**
       * Part of Spain with that power.
       */
      region: z
        .literal('mainland')
        .describe(
          'Part of Spain with that power, here and in "points": always the mainland, the only one with this data.',
        ),

      /**
       * Unit of `power`.
       */
      unit: z.literal('MW').describe('Unit of "power", here and in "points".'),

      /**
       * All-time record of winter, absent when a period is asked for.
       */
      winter: highestPowerSchema.optional().describe(winterDescription),

      /**
       * All-time record of summer, absent when a period is asked for.
       */
      summer: highestPowerSchema.optional().describe(summerDescription),
    })
    .optional()
    .describe('Instant with the highest demand. Only for demand, in "spain" and "mainland".'),

  /**
   * Hour with the highest demand, absent when the region or the period does not have it.
   */
  hour: highestHourSchema
    .extend({
      /**
       * Part of Spain that consumed it.
       */
      region: peaksRegionSchema.describe(
        'Part of Spain that consumed it, here and in "points". For "spain", it is that of "mainland".',
      ),

      /**
       * Unit of `energy`.
       */
      unit: z.literal('MWh').describe('Unit of "energy", here and in "points".'),

      /**
       * All-time record of winter, absent when a period is asked for.
       */
      winter: highestHourSchema.optional().describe(winterDescription),

      /**
       * All-time record of summer, absent when a period is asked for.
       */
      summer: highestHourSchema.optional().describe(summerDescription),
    })
    .optional()
    .describe(
      'Hour with the highest demand. Only for demand. In "canary_islands", "balearic_islands", "ceuta" and "melilla", a period only has it from 2016-01-01 on: if it starts before, this is the highest hour since that day, and if it ends before, this is absent.',
    ),

  /**
   * Day with the highest demand, renewable generation or emission-free generation, absent when no day
   * has data yet.
   */
  day: highestDaySchema
    .extend({
      /**
       * Part of Spain that consumed or generated it.
       */
      region: peaksRegionSchema.describe(
        'Part of Spain that consumed or generated it, here and in "points". The all-time records of demand and of emission-free generation of "spain" are those of "mainland".',
      ),

      /**
       * Unit of `energy`.
       */
      unit: z.literal('MWh').describe('Unit of "energy", here and in "points".'),

      /**
       * All-time record of winter, absent for the emission-free generation or when a period is asked
       * for.
       */
      winter: highestDaySchema.optional().describe(winterDayDescription),

      /**
       * All-time record of summer, absent for the emission-free generation or when a period is asked
       * for.
       */
      summer: highestDaySchema.optional().describe(summerDayDescription),
    })
    .optional()
    .describe(
      'Day with the highest demand, renewable generation or emission-free generation. The first one if several tie.',
    ),

  /**
   * Peaks of each month or year, in order, absent without a granularity.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the month or the year, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema.describe(
          'Start of the month or the year, in ISO 8601 with the Madrid offset. Each peak has its own "time".',
        ),

        /**
         * Highest instantaneous power, absent when it has no figure.
         */
        power: highestPowerSchema
          .optional()
          .describe(
            'Instant with the highest demand of the month or the year, with the region and the unit of the "power" of the whole period. Absent when it has no figure.',
          ),

        /**
         * Hour with the highest demand, absent when it has no figure.
         */
        hour: highestHourSchema
          .optional()
          .describe(
            'Hour with the highest demand of the month or the year, with the region and the unit of the "hour" of the whole period. Absent when it has no figure, such as before 2016 outside the mainland.',
          ),

        /**
         * Day with the highest demand, renewable generation or emission-free generation, absent when
         * it has no figure.
         */
        day: highestDaySchema
          .optional()
          .describe(
            'Day with the highest demand, renewable generation or emission-free generation of the month or the year, with the region and the unit of the "day" of the whole period. Absent when it has no figure.',
          ),

        /**
         * Present when the peaks of the point can still change.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the month or the year has days still to come, not published yet or not over at the last update: its peaks can still change, like those of a partial period.',
          ),
      }),
    )
    .optional()
    .describe(
      'Peaks of each month or year, in order. The peaks of the whole period, outside "points", are the highest of these. Only with a granularity. A month or a year with no figures is left out.',
    ),

  /**
   * Present when the peaks can still change, because some days are not there yet or are not whole.
   */
  partial: z
    .literal(true)
    .optional()
    .describe(
      'Present when the period has days still to come, not published yet or not over at the last update: its peaks are the highest so far, and can still change. For renewable and emission-free generation, the figure of today already includes the hours still to come, so the peak can also go down.',
    ),

  /**
   * Days of the period with no data, absent for the all-time record.
   */
  missing: missingSchema
    .optional()
    .describe(
      'Days of the period with no daily data, such as those still to come or not published yet. Empty when nothing is missing. Absent for the all-time records.',
    ),
});

/**
 * When the demand, the renewable generation or the emission-free generation of a region was at its
 * highest.
 */
export type Peaks = Readonly<z.infer<typeof peaksSchema>>;
