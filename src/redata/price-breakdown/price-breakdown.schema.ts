import { z } from 'zod';

import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { priceBreakdownGranularitySchema } from './price-breakdown-granularity.schema.ts';

/**
 * Parts of the final price, which add up to it.
 */
const componentsSchema = z.object({
  /**
   * Day-ahead market.
   */
  dayAhead: z
    .number()
    .describe(
      'Day-ahead market, where most of the electricity is bought the day before. It is the same market as "spot" in get_prices, with another average: here the hours with more electricity count more, and there every hour counts the same.',
    ),

  /**
   * Intraday markets.
   */
  intraday: z
    .number()
    .describe('Intraday markets, which correct what was bought the day before. Often negative.'),

  /**
   * Technical constraints, of the daily schedule and in real time.
   */
  technicalConstraints: z
    .number()
    .describe(
      'Adjustment service: technical constraints, which change the plants that run so that the grid can carry the electricity safely, both in the daily schedule and in real time.',
    ),

  /**
   * Secondary regulation band.
   */
  secondaryReserve: z
    .number()
    .describe(
      'Adjustment service: secondary reserve, the power kept ready to correct the balance between generation and demand within minutes.',
    ),

  /**
   * Rest of the adjustment services.
   */
  otherAdjustments: z
    .number()
    .describe(
      'The rest of the adjustment services together, such as deviations from the schedule, balancing energy that was not delivered and power factor control. Some of them are negative, and so can be the sum.',
    ),

  /**
   * Capacity payments.
   */
  capacityPayments: z
    .number()
    .describe('Capacity payments, which plants receive for being available.'),

  /**
   * Gas price cap, absent when it did not change the price.
   */
  gasCap: z
    .number()
    .optional()
    .describe(
      'Gas price cap of 2022 and 2023: what consumers paid to compensate power plants for it. It is not what the cap saved, because "dayAhead" was lower with it. Absent when it did not change the price: it only did from June 2022 to February 2023, and an average over more months counts the others as 0.',
    ),

  /**
   * What the final price has and the other components do not, or the other way around if negative.
   */
  difference: z
    .number()
    .describe(
      'Final price minus the other components, so that all of them add up to it. By month it is 0 from July 2020 to May 2025. Until June 2020 it is 0 or positive, up to 2.81 €/MWh: the final price includes what large consumers were paid for being ready to cut their demand (interruptibility), which the source does not publish as a component. Since June 2025 it is negative: the components that the source publishes add up to about 1 to 2 €/MWh more than the final price. Averages of several months can also have a cent or so of rounding here.',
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
      'Final price: the average for all consumers, before tolls, charges and taxes, so it is not the cost of a bill. It is the sum of "components".',
    ),

  /**
   * Parts of the final price, which add up to it.
   */
  components: componentsSchema.describe('Parts of the final price, which add up to it.'),

  /**
   * Adjustment services together.
   */
  adjustmentServices: z
    .object({
      /**
       * Price of all the adjustment services.
       */
      price: z
        .number()
        .describe('Sum of "technicalConstraints", "secondaryReserve" and "otherAdjustments".'),

      /**
       * Share of the final price, from 0 to 100.
       */
      percentage: z.number().describe('Share of the final price, from 0 to 100.'),

      /**
       * Cost of all the adjustment services, in euros.
       */
      cost: z.number().describe('What they cost in €: the price of each month times its energy.'),
    })
    .describe(
      'All the adjustment services together, which keep the grid stable. They are already in "components": do not add them again.',
    ),

  /**
   * Electricity that the price was paid for, in MWh.
   */
  energy: z
    .number()
    .describe(
      'Electricity that the final price was paid for, in MWh. Multiply any price here by it to get what that part cost in €, such as the gas price cap.',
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
   * Final price, parts and energy of the whole period.
   */
  summary: breakdownSchema
    .extend({
      /**
       * Present when some month of the period is missing.
       */
      partial: z
        .literal(true)
        .optional()
        .describe(
          'Present when some months of the period are in "missing": the figures cover only the others. Do not compare them with those of a whole period.',
        ),
    })
    .describe('Final price of the whole period, its parts and its energy.'),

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
         * Present when some month of the year is missing.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when some months of the year are in "missing": the figures cover only the others. Do not compare them with those of a whole year. Only with granularity "year".',
          ),

        /**
         * Last day of the last month published in the year, only when it is partial.
         */
        lastDay: z.iso
          .date()
          .optional()
          .describe('Last day of the last month published in the year. Only with "partial".'),
      }),
    )
    .describe('Final price over time, in order. A point with no month published is left out.'),

  /**
   * Parts of the period with no data.
   */
  missing: missingSchema,
});

/**
 * What the final price of electricity is made of over a period.
 */
export type PriceBreakdown = Readonly<z.infer<typeof priceBreakdownSchema>>;
