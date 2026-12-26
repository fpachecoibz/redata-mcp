import { z } from 'zod';

import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { priceBreakdownGranularitySchema } from './price-breakdown-granularity.schema.ts';

/**
 * Parts of the final price that have a figure.
 */
const componentsSchema = z.object({
  /**
   * Day-ahead market.
   */
  dayAhead: z
    .number()
    .optional()
    .describe(
      'Day-ahead market, where most of the electricity is bought the day before. It is the same market as "spot" in get_prices, with another average: here the hours with more electricity count more, and there every hour counts the same.',
    ),

  /**
   * Intraday markets.
   */
  intraday: z
    .number()
    .optional()
    .describe(
      'Intraday markets, which correct what was bought the day before. It can be negative.',
    ),

  /**
   * Technical constraints, of the daily schedule and in real time.
   */
  technicalConstraints: z
    .number()
    .optional()
    .describe(
      'Adjustment service: technical constraints, which change the plants that run so that the grid can carry the electricity safely, both in the daily schedule and in real time.',
    ),

  /**
   * Secondary regulation band.
   */
  secondaryReserve: z
    .number()
    .optional()
    .describe(
      'Adjustment service: secondary reserve, the power kept ready to correct the balance between generation and demand within minutes.',
    ),

  /**
   * Rest of the adjustment services.
   */
  otherAdjustments: z
    .number()
    .optional()
    .describe(
      'The rest of the adjustment services together, such as deviations from the schedule, balancing energy that was not delivered and power factor control. It can be negative.',
    ),

  /**
   * Capacity payments.
   */
  capacityPayments: z
    .number()
    .optional()
    .describe('Capacity payments, which plants receive for being available.'),

  /**
   * Gas price cap.
   */
  gasCap: z
    .number()
    .optional()
    .describe(
      'Gas price cap of 2022 and 2023: what consumers paid to compensate power plants for it. It is not what the cap saved, because "dayAhead" was lower with it.',
    ),
});

/**
 * Final price of electricity over some months, its parts and the energy it was paid for.
 */
const breakdownSchema = z.object({
  /**
   * Final price.
   */
  finalPrice: z
    .number()
    .describe(
      'Final price: the average for all consumers, before tolls, charges and taxes, so it is not the cost of a bill.',
    ),

  /**
   * Parts of the final price that have a figure.
   */
  components: componentsSchema.describe(
    'Parts of the final price. A part with no figure is left out, which is not a zero.',
  ),

  /**
   * Adjustment services together.
   */
  adjustmentServices: z
    .object({
      /**
       * Price of all the adjustment services, absent when it has no figure.
       */
      price: z
        .number()
        .optional()
        .describe('Price of all of them together. Absent when it has no figure.'),

      /**
       * Share of the final price, from 0 to 100, absent when `price` is.
       */
      percentage: z
        .number()
        .optional()
        .describe('Share of the final price, from 0 to 100. Absent when "price" is.'),

      /**
       * Cost of all the adjustment services, in euros, absent when it has no figure.
       */
      cost: z
        .number()
        .optional()
        .describe(
          'What all of them cost in €. That of a year is the sum of its months and, with "partial", of those published so far, which can be more than the months that the prices and "energy" cover. Absent when it, or one of the months it adds up, has no figure.',
        ),
    })
    .describe(
      'All the adjustment services together, which keep the grid stable. They are already in "components": do not add them again.',
    ),

  /**
   * Electricity that the price was paid for, in MWh, absent when it has no figure.
   */
  energy: z
    .number()
    .optional()
    .describe(
      'Electricity that the final price was paid for, in MWh. Absent when it has no figure.',
    ),
});

/**
 * What the final price of electricity is made of over a period.
 */
export const priceBreakdownSchema = z.object({
  /**
   * Part of Spain with these prices.
   */
  region: z.literal('mainland').describe('Part of Spain with these prices.'),

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: priceBreakdownGranularitySchema,

  /**
   * Unit of all the prices.
   */
  unit: z.literal('€/MWh').describe('Unit of all the prices. Divide by 1000 for €/kWh.'),

  /**
   * Unit of `energy`.
   */
  energyUnit: z.literal('MWh').describe('Unit of "energy".'),

  /**
   * Unit of `cost`.
   */
  costUnit: z.literal('€').describe('Unit of "cost".'),

  /**
   * Kind of average that all the prices are.
   */
  averageType: z
    .literal('weighted')
    .describe(
      'Kind of average that all the prices are. "weighted": the hours and the months with more electricity count more. In get_prices every hour counts the same, so "dayAhead" here and "spot" there differ, although they are the same market.',
    ),

  /**
   * Final price, parts and energy of the whole period, absent when a point has no energy.
   */
  summary: breakdownSchema
    .extend({
      /**
       * Present when the figures do not cover the whole period.
       */
      partial: z
        .literal(true)
        .optional()
        .describe(
          'Present when some point is "partial" or some months of the period are in "missing": the figures do not cover all of it. Do not compare them with those of a whole period.',
        ),
    })
    .optional()
    .describe(
      'Final price of the whole period, its parts and its energy: the average of the points, weighted by their energy, in which a part counts as 0 in the points without it. Absent when a point has no energy to weight it by.',
    ),

  /**
   * Final price, parts and energy over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        ...breakdownSchema.shape,

        /**
         * Present when the figures of a year can cover only some of its months.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the figures of a year do not cover all of it yet, such as the year in progress. Its prices and its energy can cover fewer months than those already published with granularity "month". Do not compare them with those of a whole year. Only with granularity "year".',
          ),
      }),
    )
    .describe(
      'Final price over time, in order. A month or a year with no final price published is left out.',
    ),

  /**
   * Parts of the period with no data.
   */
  missing: missingSchema,
});

/**
 * What the final price of electricity is made of over a period.
 */
export type PriceBreakdown = Readonly<z.infer<typeof priceBreakdownSchema>>;
