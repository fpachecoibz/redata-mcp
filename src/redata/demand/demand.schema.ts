import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';
import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { regionSchema } from '../shared/region.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';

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
  granularity: granularitySchema,

  /**
   * Unit of `total` and `demand`.
   */
  unit: z.literal('MWh').describe('Unit of "total" and "demand".'),

  /**
   * Sum of the points.
   */
  total: z
    .number()
    .describe(
      'Electricity consumed in all the points together. It does not include what is in "missing".',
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
            'Present when the point does not have all its data yet, such as the current month. Its demand, and the total, will grow.',
          ),
      }),
    )
    .describe('Demand over time, in order.'),

  /**
   * Parts of the period with no data.
   */
  missing: missingSchema,
});

/**
 * Electricity consumed in a region over a period.
 */
export type Demand = Readonly<z.infer<typeof demandSchema>>;
