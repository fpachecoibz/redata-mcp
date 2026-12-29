import { z } from 'zod';

import { daySchema } from '../shared/day.schema.ts';
import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { businessDemandGranularitySchema } from './business-demand-granularity.schema.ts';

/**
 * Index of electricity use, and its change on a year earlier.
 */
const indexSchema = z.object({
  /**
   * Electricity use as an index with no unit, absent when it has no figure.
   */
  index: z
    .number()
    .optional()
    .describe(
      'Electricity use as an index, relative to "indexBase". It has no unit: it is not an amount of electricity. For several months, it is their average. Absent when it has no figure.',
    ),

  /**
   * Change on the same months a year earlier, in %, absent when it has no figure.
   */
  change: z
    .number()
    .optional()
    .describe(
      'Change in electricity use on the same months a year earlier, in %. Negative when it fell. Absent when it has no figure.',
    ),
});

/**
 * Electricity use of a sector, with and without the effect of the calendar and the temperature.
 */
const sectorSchema = indexSchema.extend({
  /**
   * The index and its change without the effect of the calendar and the temperature.
   */
  underlying: indexSchema.describe(
    'The index and its change without the effect of the calendar and the temperature, as Red Eléctrica publishes them.',
  ),
});

/**
 * Electricity use of the businesses with more than 450 kW of contracted power, by sector.
 */
const sectorsSchema = z.object({
  /**
   * All of them together.
   */
  all: sectorSchema.describe(
    'All the businesses with more than 450 kW of contracted power together.',
  ),

  /**
   * Those in industry.
   */
  industry: sectorSchema.describe('Those in industry.'),

  /**
   * Those in services.
   */
  services: sectorSchema.describe('Those in services.'),

  /**
   * Those in other activities.
   */
  other: sectorSchema.describe('Those in other activities, neither industry nor services.'),
});

/**
 * Electricity use of the businesses with more than 450 kW of contracted power, by sector.
 */
export type Sectors = Readonly<z.infer<typeof sectorsSchema>>;

/**
 * How the electricity use of businesses evolved over a period, by sector.
 */
export const businessDemandSchema = z.object({
  /**
   * Part of Spain where the businesses are, which is always the mainland.
   */
  region: z
    .literal('mainland')
    .describe('Part of Spain where the businesses are, which is always the mainland.'),

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: businessDemandGranularitySchema,

  /**
   * What the indices are relative to.
   */
  indexBase: z
    .literal('2021 = 100')
    .describe('What every "index" is relative to: the electricity use of 2021 is 100.'),

  /**
   * Unit of every change.
   */
  changeUnit: z.literal('%').describe('Unit of every "change".'),

  /**
   * Figures of the 12 months up to the last one with data of the period, absent when they have none.
   */
  last12Months: z
    .object({
      /**
       * The 12 months that the figures cover.
       */
      period: periodSchema.describe('The 12 months that the figures cover.'),

      ...sectorsSchema.shape,
    })
    .optional()
    .describe(
      'Figures of the 12 months up to the last one with data of the period, with "change" on the 12 months before them. It is the best single figure for whether the consumption of businesses is growing. Absent when they have no figures, which start in January 2012.',
    ),

  /**
   * Figures over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        ...sectorsSchema.shape,

        /**
         * Present when the year has months with no data yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the year does not have all its months yet: the figures cover those up to "lastDay", and "change" compares them with the same ones a year earlier.',
          ),

        /**
         * Last day that the figures cover, only when the point is partial.
         */
        lastDay: daySchema
          .optional()
          .describe('Last day that the figures cover. Only with "partial".'),
      }),
    )
    .describe('Figures over time, in order. A point with no data is left out.'),

  /**
   * Parts of the period with no data.
   */
  missing: missingSchema,
});

/**
 * How the electricity use of businesses evolved over a period, by sector.
 */
export type BusinessDemand = Readonly<z.infer<typeof businessDemandSchema>>;
