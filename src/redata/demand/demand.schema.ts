import { z } from 'zod';

import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { regionSchema } from '../shared/region.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { demandGranularitySchema } from './demand-granularity.schema.ts';

/**
 * Demand of one hour.
 */
const hourDemandSchema = z.object({
  /**
   * Start of the hour, in ISO 8601 with the Madrid offset.
   */
  time: timeSchema.describe('Start of the hour, in ISO 8601 with the Madrid offset.'),

  /**
   * Electricity consumed in that hour.
   */
  demand: z.number().describe('Electricity consumed in that hour.'),
});

/**
 * Electricity consumed in a region over a period.
 */
export const demandSchema = z.object({
  /**
   * Part of Spain that consumed it.
   */
  region: regionSchema,

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: demandGranularitySchema,

  /**
   * What the figures measure.
   */
  basis: z
    .enum(['metered', 'real_time', 'real_time_with_self_consumption'])
    .describe(
      'What the figures measure. "metered": electricity taken from the grid. "real_time": real-time measurements of the same, which differ slightly. "real_time_with_self_consumption": real-time measurements plus an estimate of the solar electricity that homes and businesses generate and consume themselves, which adds the most around midday. Only compare figures with the same basis.',
    ),

  /**
   * Unit of `total` and `demand`.
   */
  unit: z.literal('MWh').describe('Unit of "total" and "demand".'),

  /**
   * Demand at this moment, absent when the answer does not have it.
   */
  current: z
    .object({
      /**
       * Moment of the measurement, in ISO 8601 with the Madrid offset.
       */
      time: timeSchema.describe('Moment of the measurement, in ISO 8601 with the Madrid offset.'),

      /**
       * Power being consumed at that moment.
       */
      power: z
        .number()
        .describe(
          'Power being consumed at that moment. It is a rate, not an amount of energy such as "demand".',
        ),

      /**
       * Unit of `power`.
       */
      unit: z.literal('MW').describe('Unit of "power".'),
    })
    .optional()
    .describe(
      'Demand right now: the last real-time measurement of today. Only for "spain", with granularity "hour" and today in the period.',
    ),

  /**
   * Sum of the points.
   */
  total: z
    .number()
    .describe(
      'Electricity consumed in all the points together. It does not include what is in "missing" or "missingHours".',
    ),

  /**
   * Hour with the highest demand, absent when the points are not hours or none is whole.
   */
  max: hourDemandSchema
    .optional()
    .describe(
      'Hour of the period with the highest demand, without the hour in progress. The first one if several tie. Only with granularity "hour".',
    ),

  /**
   * Hour with the lowest demand, absent when the points are not hours or none is whole.
   */
  min: hourDemandSchema
    .optional()
    .describe(
      'Hour of the period with the lowest demand, without the hour in progress. The first one if several tie. Only with granularity "hour".',
    ),

  /**
   * Demand over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        /**
         * Electricity consumed in the point.
         */
        demand: z.number().describe('Electricity consumed in the point.'),

        /**
         * Present when the point does not have all its data yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the point does not have all its data yet, such as the hour in progress or the current month. Its demand, and the total, will grow.',
          ),
      }),
    )
    .describe('Demand over time, in order. A point with no data is left out.'),

  /**
   * Parts of the period with no data.
   */
  missing: missingSchema,

  /**
   * Hours with no data in the days that have some, absent when the points are not hours.
   */
  missingHours: z
    .array(
      z.object({
        /**
         * Start of the first hour with no data.
         */
        firstHour: timeSchema.describe(
          'Start of the first hour with no data, in ISO 8601 with the Madrid offset.',
        ),

        /**
         * Start of the last hour with no data.
         */
        lastHour: timeSchema.describe(
          'Start of the last hour with no data, included, in ISO 8601 with the Madrid offset.',
        ),
      }),
    )
    .optional()
    .describe(
      'Runs of hours with no data, including those of today still to come. The days with no data at all are in "missing" instead. Only with granularity "hour", and empty when nothing is missing.',
    ),
});

/**
 * Electricity consumed in a region over a period.
 */
export type Demand = Readonly<z.infer<typeof demandSchema>>;
