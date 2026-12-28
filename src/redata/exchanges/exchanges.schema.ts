import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { countryOrAllSchema } from './country-or-all.schema.ts';
import { countrySchema } from './country.schema.ts';
import { lineOrAllSchema } from './line-or-all.schema.ts';
import { lineSchema } from './line.schema.ts';

/**
 * Physical or scheduled exchanges in each direction, seen from Spain, and the balance.
 */
const figuresSchema = z.object({
  /**
   * Electricity that entered Spain, or that was agreed to enter it.
   */
  imports: z
    .number()
    .optional()
    .describe(
      'Electricity that entered Spain, or that was agreed to enter it when "kind" is "scheduled", as a positive number. Absent when it is missing.',
    ),

  /**
   * Electricity that left Spain, or that was agreed to leave it.
   */
  exports: z
    .number()
    .optional()
    .describe(
      'Electricity that left Spain, or that was agreed to leave it when "kind" is "scheduled", as a positive number. Absent when it is missing.',
    ),

  /**
   * Published net balance, positive with more imports than exports.
   */
  netImports: z
    .number()
    .optional()
    .describe(
      'Published net balance, or the sum of several. Positive: more imports than exports. Negative: more exports than imports. It can be there when "imports" or "exports" is not. Absent when none is published.',
    ),
});

/**
 * Physical or scheduled exchanges of electricity between Spain and other countries over a period.
 */
export const exchangesSchema = z.object({
  /**
   * Country on the other side of the border, or all of them.
   */
  country: countryOrAllSchema,

  /**
   * Present when the figures are the electricity that was agreed to be exchanged.
   */
  kind: z
    .literal('scheduled')
    .optional()
    .describe(
      'Present when all the figures are electricity that was agreed to be exchanged. Absent when they are electricity that crossed the border.',
    ),

  /**
   * Power line that was asked for, or all of them, absent when none was.
   */
  line: lineOrAllSchema
    .optional()
    .describe(
      'Power line that the whole answer is about, or "all" when "lines" has those of the country. Absent when no line was asked for.',
    ),

  /**
   * Published name of the line, present when the whole answer is about one.
   */
  name: z
    .string()
    .optional()
    .describe(
      'Name of the line, as Red Eléctrica publishes it. Present when the whole answer is about one line.',
    ),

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
   * Sum of the points.
   */
  total: figuresSchema.describe(
    'Exchanges of all the points together: those of the line when "line" is one, and those of the whole border otherwise. "imports" and "exports" do not include what is in "missing".',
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
   * Sum of the points of each power line with the country, from the one that carried the most.
   */
  lines: z
    .array(
      z.object({
        /**
         * Power line that crosses the border.
         */
        line: lineSchema,

        /**
         * Name of the line, as REData publishes it.
         */
        name: z.string().describe('Name of the line, as Red Eléctrica publishes it.'),

        ...figuresSchema.shape,

        /**
         * Present when the line has no figure for some day of the period.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the line has no figure for imports, exports or both on some day of the period. To know which days, ask for that line.',
          ),
      }),
    )
    .optional()
    .describe(
      'Exchanges through each line of the country in all the points together, from the line that carried the most, imports plus exports, to the one that carried the least. Present when "line" is "all". A line with no data at all is left out.',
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
            'Present when the point does not have all its data yet, such as the current month: some of its days are not published, which "missing" lists, or were not over at the last update. Its figures, and those of the whole period, will change.',
          ),
      }),
    )
    .describe(
      'Exchanges over time, in order: those of the line when "line" is one, and those of the whole border otherwise. A point with no data at all is left out.',
    ),

  /**
   * Parts of the period with no figure for imports, exports or both.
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
            'Why it is missing. "not_published_yet": the days come after the last one published. Physical exchanges are published about two weeks late, and scheduled ones reach today. "no_data": the exchanges of those days are already published, without this figure, which is not the same as a zero.',
          ),
      }),
    )
    .describe(
      'Parts of the period with no figure for imports, exports or both, for each country asked for, or for the line when "line" is one. The balance can be there all the same. Empty when nothing is missing.',
    ),
});

/**
 * Physical or scheduled exchanges of electricity between Spain and other countries over a period.
 */
export type Exchanges = Readonly<z.infer<typeof exchangesSchema>>;
