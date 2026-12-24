import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { countryOrAllSchema } from './country-or-all.schema.ts';
import { countrySchema } from './country.schema.ts';

/**
 * Electricity that crossed the border in each direction, and the balance.
 */
const figuresSchema = z.object({
  /**
   * Electricity that entered Spain.
   */
  imports: z
    .number()
    .optional()
    .describe('Electricity that entered Spain, as a positive number. Absent when it is missing.'),

  /**
   * Electricity that left Spain.
   */
  exports: z
    .number()
    .optional()
    .describe('Electricity that left Spain, as a positive number. Absent when it is missing.'),

  /**
   * Imports minus exports.
   */
  netImports: z
    .number()
    .optional()
    .describe(
      'Net balance: "imports" minus "exports". Positive: Spain imported more than it exported. Negative: it exported more. Absent when either of them is.',
    ),
});

/**
 * Electricity that crossed the borders of Spain over a period.
 */
export const exchangesSchema = z.object({
  /**
   * Country on the other side of the border, or all of them.
   */
  country: countryOrAllSchema,

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: granularitySchema,

  /**
   * Unit of all the figures.
   */
  unit: z.literal('MWh').describe('Unit of all the figures.'),

  /**
   * Present when the figures are approximate.
   */
  approximate: z
    .literal(true)
    .optional()
    .describe(
      'Present when the period starts before 2011. The figures of those years are approximate: they can differ from the official electricity balance by more than 1 TWh (1000000 MWh) a year.',
    ),

  /**
   * Sum of the points.
   */
  total: figuresSchema.describe(
    'Exchanges of all the points together. They do not include what is in "missing".',
  ),

  /**
   * Sum of the points of each country.
   */
  countries: z
    .partialRecord(countrySchema, figuresSchema)
    .optional()
    .describe(
      'Exchanges with each country in all the points together. Present when "country" is "all". A country with no data at all is left out.',
    ),

  /**
   * Exchanges over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        ...figuresSchema.shape,

        /**
         * Exchanges of the point with each country.
         */
        countries: z
          .partialRecord(countrySchema, figuresSchema)
          .optional()
          .describe(
            'Exchanges with each country in the point. Present when "country" is "all" and the period has 31 points or fewer. A country with no data in the point is left out.',
          ),

        /**
         * Present when the point does not have all its data yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the point does not have all its data yet, such as the current month: "missing" says which days are not there. Its figures, and those of the whole period, will change.',
          ),
      }),
    )
    .describe('Exchanges over time, in order. A point with no data at all is left out.'),

  /**
   * Parts of the period with no data.
   */
  missing: z
    .array(
      z.object({
        /**
         * Country whose data is missing.
         */
        country: countrySchema.describe('Country whose data is missing.'),

        /**
         * Flow that is missing.
         */
        flow: z
          .enum(['imports', 'exports', 'both'])
          .describe('Flow that is missing: "imports", "exports" or "both".'),

        ...periodSchema.shape,

        /**
         * Why it is missing.
         */
        reason: z
          .enum(['not_published_yet', 'no_data'])
          .describe(
            'Why it is missing. "not_published_yet": the days are recent or still to come, and exchanges are published about two weeks late. "no_data": there is no figure for those days, which is not the same as a zero.',
          ),
      }),
    )
    .describe(
      'Parts of the period with no data, for each country asked for. Empty when nothing is missing.',
    ),
});

/**
 * Electricity that crossed the borders of Spain over a period.
 */
export type Exchanges = Readonly<z.infer<typeof exchangesSchema>>;
