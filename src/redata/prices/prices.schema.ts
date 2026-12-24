import { z } from 'zod';

import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { priceGranularitySchema } from './price-granularity.schema.ts';

const hourSchema = timeSchema.describe('Start of the hour, in ISO 8601 with the Madrid offset.');

/**
 * Price of one hour.
 */
const hourPriceSchema = z.object({
  /**
   * Start of the hour, in ISO 8601 with the Madrid offset.
   */
  time: hourSchema,

  /**
   * Price in that hour.
   */
  price: z.number().describe('Price in that hour.'),
});

/**
 * Average and extremes of one price over a period.
 */
const priceSummarySchema = z.object({
  /**
   * Average of all the hours of the period that have a price.
   */
  average: z
    .number()
    .describe(
      'Average of all the hours of the period that have a price. It does not count those in "missing".',
    ),

  /**
   * Cheapest hour.
   */
  min: hourPriceSchema.describe(
    'Cheapest hour of the period, also when the points are days. The first one if several tie.',
  ),

  /**
   * Most expensive hour.
   */
  max: hourPriceSchema.describe(
    'Most expensive hour of the period, also when the points are days. The first one if several tie.',
  ),
});

/**
 * What electricity costs over a period: the regulated tariff and the spot market price.
 */
export const pricesSchema = z.object({
  /**
   * Part of Spain with these prices.
   */
  region: z
    .literal('mainland')
    .describe(
      'Part of Spain with these prices. The PVPC is the same in the Balearic and Canary Islands, and differs in some hours in Ceuta and Melilla.',
    ),

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: priceGranularitySchema,

  /**
   * Unit of all the prices.
   */
  unit: z.literal('€/MWh').describe('Unit of all the prices. Divide by 1000 for €/kWh.'),

  /**
   * Kind of average that `average` and the points by day are.
   */
  averageType: z
    .literal('simple')
    .describe(
      'Kind of average that "average" and the points by day are. "simple": every hour counts the same, however much electricity was consumed in it.',
    ),

  /**
   * Prices of the hour in progress, absent when the period leaves it out or it has no price.
   */
  current: z
    .object({
      /**
       * Start of the hour, in ISO 8601 with the Madrid offset.
       */
      time: hourSchema,

      /**
       * PVPC in this hour.
       */
      pvpc: z.number().optional().describe('PVPC in this hour. Absent when it is missing.'),

      /**
       * Spot market price in this hour.
       */
      spot: z
        .number()
        .optional()
        .describe('Spot market price in this hour. Absent when it is missing.'),
    })
    .optional()
    .describe(
      'Prices right now: those of the hour in progress. Absent when the period does not include it or it has no price.',
    ),

  /**
   * Average and extremes of each price over the whole period.
   */
  summary: z
    .object({
      /**
       * Summary of the PVPC.
       */
      pvpc: priceSummarySchema
        .optional()
        .describe(
          'Summary of the PVPC, the regulated tariff. Absent when no hour of the period has it.',
        ),

      /**
       * Summary of the spot market price.
       */
      spot: priceSummarySchema
        .optional()
        .describe('Summary of the spot market price. Absent when no hour of the period has it.'),
    })
    .describe(
      'Average, cheapest hour and most expensive hour of each price over the whole period.',
    ),

  /**
   * Prices over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        /**
         * PVPC in the point.
         */
        pvpc: z
          .number()
          .optional()
          .describe(
            'PVPC in the point: the price of the hour, or the average of the hours of the day. Absent when it is missing.',
          ),

        /**
         * Spot market price in the point.
         */
        spot: z
          .number()
          .optional()
          .describe(
            'Spot market price in the point: the price of the hour, or the average of the hours of the day. Absent when it is missing.',
          ),
      }),
    )
    .describe('Prices over time, in order. A point with no price at all is left out.'),

  /**
   * Hours of the period with no price, in order for each price.
   */
  missing: z
    .array(
      z.object({
        /**
         * Price that is missing.
         */
        price: z.enum(['pvpc', 'spot']).describe('Price that is missing.'),

        /**
         * Start of the first hour without it.
         */
        firstHour: timeSchema.describe(
          'Start of the first hour without it, in ISO 8601 with the Madrid offset.',
        ),

        /**
         * Start of the last hour without it.
         */
        lastHour: timeSchema.describe(
          'Start of the last hour without it, included, in ISO 8601 with the Madrid offset.',
        ),

        /**
         * Why it is missing.
         */
        reason: z
          .enum(['not_published_yet', 'no_data'])
          .describe(
            'Why it is missing. "not_published_yet": the day is still to come, and its prices are published the day before. "no_data": there is no price for those hours, such as the PVPC before 2021-06-01.',
          ),
      }),
    )
    .describe(
      'Runs of hours of the period with no price, for each price. Empty when nothing is missing.',
    ),
});

/**
 * What electricity costs over a period: the regulated tariff and the spot market price.
 */
export type Prices = Readonly<z.infer<typeof pricesSchema>>;
