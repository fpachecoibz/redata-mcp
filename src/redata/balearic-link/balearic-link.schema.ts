import { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';
import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';

/**
 * Electricity that the mainland sent to the Balearic Islands over a period.
 */
export const balearicLinkSchema = z.object({
  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: granularitySchema,

  /**
   * Unit of `total` and `netToBalearicIslands`.
   */
  unit: z.literal('MWh').describe('Unit of "total" and "netToBalearicIslands".'),

  /**
   * Sum of the points.
   */
  total: z
    .number()
    .describe(
      'Sum of "netToBalearicIslands" in all the points. It does not include what is in "missing".',
    ),

  /**
   * Electricity sent over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        /**
         * Electricity that the mainland sent to the islands minus the one it received.
         */
        netToBalearicIslands: z
          .number()
          .describe(
            'Electricity that the mainland sent to the Balearic Islands minus the electricity it received from them. Positive: it sent more. Negative: it received more.',
          ),

        /**
         * Present when the point does not have all its data yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the point does not have all its data yet, such as today or the current month. Its figure, and the total, only cover the data there is.',
          ),
      }),
    )
    .describe('Electricity sent over time, in order. A point with no data is left out.'),

  /**
   * Parts of the period with no data.
   */
  missing: missingSchema,
});

/**
 * Electricity that the mainland sent to the Balearic Islands over a period.
 */
export type BalearicLink = Readonly<z.infer<typeof balearicLinkSchema>>;
