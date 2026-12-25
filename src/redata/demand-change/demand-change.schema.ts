import { z } from 'zod';

import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { demandChangeGranularitySchema } from './demand-change-granularity.schema.ts';
import { demandChangeRegionSchema } from './demand-change-region.schema.ts';

/**
 * Causes of a change in demand, in percentage points.
 */
const componentsSchema = z.object({
  /**
   * Part due to the working days and holidays.
   */
  calendar: z
    .number()
    .describe(
      'Part due to the calendar: more or fewer working days and holidays than a year earlier.',
    ),

  /**
   * Part due to the temperature.
   */
  temperature: z
    .number()
    .describe(
      'Part due to the temperature: hotter or colder than a year earlier, not than normal.',
    ),

  /**
   * Change left once the other two are removed.
   */
  underlying: z
    .number()
    .describe(
      'Underlying change: what is left once the calendar and the temperature are removed. It is a change, not an amount of energy. It has everything else together: economic activity, electrification, efficiency and self-consumption, which takes demand off the grid. The source does not split it.',
    ),
});

/**
 * Change in demand on a year earlier, and its causes.
 */
const changeSchema = z.object({
  /**
   * Change on the same dates a year earlier, in %.
   */
  change: z
    .number()
    .describe('Change in demand on the same dates a year earlier, in %. Negative when it fell.'),

  /**
   * Causes of the change, which add up to it.
   */
  components: componentsSchema.describe(
    'Causes of the change, in percentage points. They add up to "change", except for a difference of up to about 0.02 in a few months.',
  ),

  /**
   * Present while the last month in the figures can still be revised.
   */
  provisional: z
    .literal(true)
    .optional()
    .describe(
      'Present while the last month in the figures is still to be revised, which can move them by up to about one point.',
    ),
});

/**
 * Why the demand of a region changed over a period.
 */
export const demandChangeSchema = z.object({
  /**
   * Part of Spain whose demand changed.
   */
  region: demandChangeRegionSchema,

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: demandChangeGranularitySchema,

  /**
   * Unit of `change`, and of its components as percentage points.
   */
  unit: z
    .literal('%')
    .describe('Unit of "change". Its components are percentage points of the same change.'),

  /**
   * Change over the 12 months up to the last one published of the period.
   */
  last12Months: changeSchema
    .extend({
      /**
       * The 12 months that the change covers.
       */
      period: periodSchema.describe('The 12 months that the change covers.'),
    })
    .describe(
      'Change over the 12 months up to the last one published of the period, on the 12 months before them. It is the best single figure for whether demand is growing.',
    ),

  /**
   * Change over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        ...changeSchema.shape,

        /**
         * Present when some month of the year is not published yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the year is not published whole: the figures compare its first months, up to "lastDay", with the same months a year earlier. Only with granularity "year".',
          ),

        /**
         * Last day that the figures cover, only when the point is partial.
         */
        lastDay: z.iso
          .date()
          .optional()
          .describe('Last day that the figures cover. Only with "partial".'),
      }),
    )
    .describe(
      'Change over time, in order: each month on the same month a year earlier, or each year on the one before. A point with no data is left out.',
    ),

  /**
   * Parts of the period with no data.
   */
  missing: missingSchema,
});

/**
 * Why the demand of a region changed over a period.
 */
export type DemandChange = Readonly<z.infer<typeof demandChangeSchema>>;
