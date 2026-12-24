import { z } from 'zod';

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
         * Values over time, in order.
         */
        values: z.array(
          z.object({
            /**
             * The figure, in the unit of the indicator.
             */
            value: z.number(),

            /**
             * Start of the point, with milliseconds and the Madrid offset.
             */
            datetime: z.iso.datetime({ offset: true }),
          }),
        ),
      }),
    }),
  ),
});
