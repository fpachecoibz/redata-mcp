import { z } from 'zod';

import { missingHoursSchema } from '../shared/missing-hours.schema.ts';
import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';

/**
 * Electricity expected to be consumed in Spain over a period, next to what was consumed.
 */
export const demandForecastSchema = z.object({
  /**
   * Part of Spain the figures are about.
   */
  region: z
    .literal('spain')
    .describe('Part of Spain the figures are about: always the whole country.'),

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Unit of the figures, except those of `current`.
   */
  unit: z
    .literal('MWh')
    .describe(
      'Unit of every figure, except those of "current", which have their own, "hours" and "differencePercentage".',
    ),

  /**
   * Demand at this moment against the forecast, absent when the answer does not have it.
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
      power: z.number().describe('Power being consumed at that moment.'),

      /**
       * Power that was expected to be consumed at that moment.
       */
      forecastPower: z
        .number()
        .optional()
        .describe(
          'Power that was expected to be consumed at that same moment. Absent when it has no forecast.',
        ),

      /**
       * `power` minus `forecastPower`.
       */
      difference: z
        .number()
        .optional()
        .describe(
          '"power" minus "forecastPower": positive when more is being consumed than expected. Absent when that moment has no forecast.',
        ),

      /**
       * Unit of the three figures.
       */
      unit: z
        .literal('MW')
        .describe(
          'Unit of "power", "forecastPower" and this "difference". It is a rate, not an amount of energy such as the rest of the figures.',
        ),
    })
    .optional()
    .describe(
      'Demand right now against the forecast: the last real-time measurement of today. It tells whether more or less is being consumed than expected. Only with today in the period.',
    ),

  /**
   * What was consumed against what was expected, absent when no hour can be compared.
   */
  comparison: z
    .object({
      /**
       * Number of hours compared.
       */
      hours: z
        .number()
        .describe(
          'Number of hours compared. When it is lower than the hours of the period, the rest of the figures are not those of the whole period: say so.',
        ),

      /**
       * Electricity consumed in those hours.
       */
      demand: z.number().describe('Electricity consumed in those hours together.'),

      /**
       * Electricity expected to be consumed in those hours.
       */
      forecast: z.number().describe('Electricity expected to be consumed in those hours together.'),

      /**
       * `demand` minus `forecast`.
       */
      difference: z
        .number()
        .describe(
          '"demand" minus "forecast": positive when more was consumed than expected. The errors of hours above and below the forecast cancel out in it.',
        ),

      /**
       * `difference` as a percentage of `forecast`.
       */
      differencePercentage: z.number().describe('"difference" in % of "forecast".'),

      /**
       * Average of the differences of each hour, all as positive.
       */
      averageDeviation: z
        .number()
        .describe(
          'How far the forecast was from the demand in an average hour, above or below it. Errors do not cancel out in it, so it tells how accurate the forecast was hour by hour.',
        ),
    })
    .optional()
    .describe(
      'What was consumed against what was expected, only over the hours that have a "difference": those that are over, with the whole demand and the whole forecast. Absent when there are none.',
    ),

  /**
   * Forecast of the hours still to come, absent when the period has none.
   */
  upcoming: z
    .object({
      /**
       * Start of the last hour with a forecast.
       */
      lastHour: timeSchema.describe(
        'Start of the last hour of the period with a forecast, in ISO 8601 with the Madrid offset.',
      ),

      /**
       * Electricity expected to be consumed in all of them.
       */
      total: z
        .number()
        .describe('Electricity expected to be consumed in all these hours together.'),

      /**
       * Hour with the highest forecast.
       */
      max: z
        .object({
          /**
           * Start of the hour, in ISO 8601 with the Madrid offset.
           */
          time: timeSchema.describe('Start of the hour, in ISO 8601 with the Madrid offset.'),

          /**
           * Electricity expected to be consumed in that hour.
           */
          forecast: z.number().describe('Electricity expected to be consumed in that hour.'),
        })
        .describe('Hour with the highest forecast. The first one if several tie.'),
    })
    .optional()
    .describe(
      'Forecast of the hours of the period that have not started yet, without those that lack part of it. Absent when there are none.',
    ),

  /**
   * Hours of the period, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the hour, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema.describe('Start of the hour, in ISO 8601 with the Madrid offset.'),

        /**
         * Electricity expected to be consumed in the hour.
         */
        forecast: z
          .number()
          .optional()
          .describe('Electricity expected to be consumed in the hour.'),

        /**
         * Electricity that power plants were due to generate in the hour.
         */
        scheduled: z
          .number()
          .optional()
          .describe(
            'Electricity that power plants are due to generate in the hour, without the self-consumption that is not scheduled in the markets.',
          ),

        /**
         * `scheduled` plus an estimate of the self-consumption that it leaves out.
         */
        scheduledWithSelfConsumption: z
          .number()
          .optional()
          .describe(
            '"scheduled" plus an estimate of the self-consumption that it leaves out. Since 2025-12-11, when "demand" and "forecast" began to include that self-consumption too: from that date, this is the one to compare with them.',
          ),

        /**
         * Electricity consumed in the hour.
         */
        demand: z
          .number()
          .optional()
          .describe(
            'Electricity consumed in the hour, from real-time measurements. Absent in the hours still to come.',
          ),

        /**
         * `demand` minus `forecast`.
         */
        difference: z
          .number()
          .optional()
          .describe(
            '"demand" minus "forecast": positive when more was consumed than expected. Only in the hours that are over, with the whole demand and the whole forecast.',
          ),

        /**
         * Present when the hour is in progress or some of its figures lack measurements.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the hour is in progress, or some of its figures lack part of their data: they only cover the data there is. If it has a "difference", "demand" and "forecast" are whole and only a schedule is not: do not compare the schedules. If it has none, do not compare any of its figures, with each other or with those of another hour.',
          ),
      }),
    )
    .describe(
      'Hours of the period, in order. An hour with no data is left out, and so is each figure that an hour does not have.',
    ),

  /**
   * Days with no forecast.
   */
  missing: missingSchema.describe(
    'Days of the period with no forecast at all, such as those it does not reach yet and some past ones. They can have "demand". Empty when every day has some.',
  ),

  /**
   * Hours with no forecast in the days that have some.
   */
  missingHours: missingHoursSchema.describe(
    'Runs of hours with no forecast, in the days that have it for other hours. The days with no forecast at all are in "missing" instead. Empty when nothing is missing.',
  ),
});

/**
 * Electricity expected to be consumed in Spain over a period, next to what was consumed.
 */
export type DemandForecast = Readonly<z.infer<typeof demandForecastSchema>>;
