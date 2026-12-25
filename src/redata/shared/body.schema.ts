import { z } from 'zod';

import { valuesSchema } from './values.schema.ts';

/**
 * Body of a widget whose indicators are not in groups.
 */
export const bodySchema = z.object({
  /**
   * Indicators of the widget.
   */
  included: z.array(
    z.object({
      /**
       * Code of the indicator.
       */
      id: z.string(),

      /**
       * Data of the indicator.
       */
      attributes: z.object({
        /**
         * When REData last recalculated the data of the first month of the values.
         */
        'last-update': z.iso.datetime({ offset: true }).optional(),

        /**
         * Values over time, in order.
         */
        values: valuesSchema,

        /**
         * All-time record of the months from October to May, only in the widgets of peaks.
         */
        maxValueWinter: valuesSchema.optional(),

        /**
         * All-time record of the months from June to September, only in the widgets of peaks.
         */
        maxValueSummer: valuesSchema.optional(),
      }),
    }),
  ),
});
