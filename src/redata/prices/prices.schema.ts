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
 * Average price of one day.
 */
const dayPriceSchema = z.object({
  /**
   * Start of the day, in ISO 8601 with the Madrid offset.
   */
  time: timeSchema.describe('Start of the day, in ISO 8601 with the Madrid offset.'),

  /**
   * Average price of that day.
   */
  price: z.number().describe('Average price of that day.'),
});

/**
 * Average price of one month.
 */
const monthPriceSchema = z.object({
  /**
   * Start of the month, in ISO 8601 with the Madrid offset.
   */
  time: timeSchema.describe('Start of the month, in ISO 8601 with the Madrid offset.'),

  /**
   * Average price of that month.
   */
  price: z.number().describe('Average price of that month.'),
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
   * Present when some hour of the period has no price or is partial.
   */
  partial: z
    .literal(true)
    .optional()
    .describe(
      'Present when some hour of the period has no price, or lacks a quarter of the spot price: the average is not that of the whole period.',
    ),

  /**
   * Cheapest whole hour, absent when there is none.
   */
  min: hourPriceSchema
    .optional()
    .describe(
      'Cheapest hour of the period, whatever the size of the points. Only whole hours count, those that lack no quarter. The first one if several tie. Absent when no hour is whole.',
    ),

  /**
   * Most expensive whole hour, absent when there is none.
   */
  max: hourPriceSchema
    .optional()
    .describe(
      'Most expensive hour of the period, whatever the size of the points. Only whole hours count, those that lack no quarter. The first one if several tie. Absent when no hour is whole.',
    ),

  /**
   * Cheapest whole day, only by month and by year.
   */
  minDay: dayPriceSchema
    .optional()
    .describe(
      'Day of the period with the lowest average. Only whole days count, those in which every hour has this price and is whole. The first one if several tie. Absent when no day is whole. Only with granularity "month" or "year".',
    ),

  /**
   * Most expensive whole day, only by month and by year.
   */
  maxDay: dayPriceSchema
    .optional()
    .describe(
      'Day of the period with the highest average. Only whole days count, those in which every hour has this price and is whole. The first one if several tie. Absent when no day is whole. Only with granularity "month" or "year".',
    ),

  /**
   * Cheapest whole month, only by month and by year.
   */
  minMonth: monthPriceSchema
    .optional()
    .describe(
      'Month of the period with the lowest average. Only whole months count, those in which every hour has this price and is whole. The first one if several tie. Absent when no month is whole. Only with granularity "month" or "year".',
    ),

  /**
   * Most expensive whole month, only by month and by year.
   */
  maxMonth: monthPriceSchema
    .optional()
    .describe(
      'Month of the period with the highest average. Only whole months count, those in which every hour has this price and is whole. The first one if several tie. Absent when no month is whole. Only with granularity "month" or "year".',
    ),
});

/**
 * Average and extremes of the spot price over a period, and its hours at zero or below.
 */
const spotSummarySchema = priceSummarySchema.extend({
  /**
   * Whole hours of the period with a negative spot price, absent when no hour is whole.
   */
  hoursWithNegativeSpot: z
    .number()
    .optional()
    .describe(
      'Number of hours of the period with a spot price below zero, whatever the size of the points. It goes by the price of each hour rounded to two decimals, the one given with granularity "hour". Only whole hours count, those that lack no quarter: with "partial", it covers only the hours there are. Absent when no hour is whole.',
    ),

  /**
   * Whole hours of the period with a spot price of zero, absent when no hour is whole.
   */
  hoursWithZeroSpot: z
    .number()
    .optional()
    .describe(
      'Number of hours of the period with a spot price of exactly zero, whatever the size of the points. The negative ones are not in it. It goes by the price of each hour rounded to two decimals, the one given with granularity "hour". Only whole hours count, those that lack no quarter: with "partial", it covers only the hours there are. Absent when no hour is whole.',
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
   * Kind of average that `average` and the points by day, month and year are.
   */
  averageType: z
    .literal('simple')
    .describe(
      'Kind of average that "average" and the points by day, month and year are. "simple": every hour counts the same, however much electricity was consumed in it, so it differs from the averages weighted by energy, such as "dayAhead" in get_price_breakdown, which is the same market as "spot".',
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
      pvpc: z
        .number()
        .optional()
        .describe(
          'PVPC in this hour. Without taxes or the fixed charge for contracted power, so it is not the cost of a bill. Absent when it is missing.',
        ),

      /**
       * Spot market price in this hour.
       */
      spot: z
        .number()
        .optional()
        .describe('Spot market price in this hour. Absent when it is missing.'),

      /**
       * Present when the spot price lacks some quarter of the hour.
       */
      partial: z
        .literal(true)
        .optional()
        .describe(
          'Present when this hour lacks some of the four quarters that the spot price has had since 2025-01-01: "spot" is the average of those there are.',
        ),
    })
    .optional()
    .describe(
      'Prices right now: those of the hour in progress. Absent when the period does not include it or it has no price.',
    ),

  /**
   * Average and extremes of each price over the whole period, and hours of the spot price at zero or
   * below.
   */
  summary: z
    .object({
      /**
       * Summary of the PVPC.
       */
      pvpc: priceSummarySchema
        .optional()
        .describe(
          'Summary of the PVPC, the regulated tariff. Without taxes or the fixed charge for contracted power, so it is not the cost of a bill. Absent when no hour of the period has it.',
        ),

      /**
       * Summary of the spot market price.
       */
      spot: spotSummarySchema
        .optional()
        .describe('Summary of the spot market price. Absent when no hour of the period has it.'),
    })
    .describe(
      'Average and extremes of each price over the whole period: its cheapest and most expensive hour and, with granularity "month" or "year", also day and month. For the spot price, also how many hours it was zero or negative.',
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
            'PVPC in the point: the price of the hour, or the average of the hours of the day, month or year that have it. Without taxes or the fixed charge for contracted power, so it is not the cost of a bill. Absent when no hour of the point has it.',
          ),

        /**
         * Spot market price in the point.
         */
        spot: z
          .number()
          .optional()
          .describe(
            'Spot market price in the point: the price of the hour, or the average of the hours of the day, month or year that have it. Absent when no hour of the point has it.',
          ),

        /**
         * Whole hours of the point with a negative spot price, only by day, month and year, and
         * absent when no hour is whole.
         */
        hoursWithNegativeSpot: z
          .number()
          .optional()
          .describe(
            'Number of hours of the point with a spot price below zero. It goes by the price of each hour rounded to two decimals, the one given with granularity "hour". Only whole hours count, those that lack no quarter: with "partial", it covers only the hours there are. Absent when no hour of the point has a whole spot price. Only with granularity "day", "month" or "year".',
          ),

        /**
         * Whole hours of the point with a spot price of zero, only by day, month and year, and absent
         * when no hour is whole.
         */
        hoursWithZeroSpot: z
          .number()
          .optional()
          .describe(
            'Number of hours of the point with a spot price of exactly zero. The negative ones are not in it. It goes by the price of each hour rounded to two decimals, the one given with granularity "hour". Only whole hours count, those that lack no quarter: with "partial", it covers only the hours there are. Absent when no hour of the point has a whole spot price. Only with granularity "day", "month" or "year".',
          ),

        /**
         * Present when a price of the point does not cover all of it.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when "pvpc", "spot" or both do not cover the whole point, and are the average of what there is. An hour is partial when it lacks some of the four quarters that the spot price has had since 2025-01-01. A day, month or year is partial when some of its hours have no price, such as those not published yet, or are partial, and a month or year also when the period ends before it does. "missing" tells which price lacks which hours of the period, but not which quarters. A price that is absent from the point does not count. Do not compare a partial price with a whole one.',
          ),

        /**
         * Last day that all the prices in the point reach, only when it is a partial month or year.
         */
        lastDay: z.iso
          .date()
          .optional()
          .describe(
            'Last day that all the prices in the point reach. Only with "partial", and granularity "month" or "year".',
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
      'Runs of hours of the period with no price, for each price. An hour that only lacks some quarter of the spot price has one, so it is not here. Empty when every hour has both prices.',
    ),
});

/**
 * What electricity costs over a period: the regulated tariff and the spot market price.
 */
export type Prices = Readonly<z.infer<typeof pricesSchema>>;
