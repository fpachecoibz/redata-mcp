import { z } from 'zod';

import { valuesSchema } from './values.schema.ts';

/**
 * Series of values of a widget.
 */
const indicatorSchema = z.object({
  /**
   * Code of the indicator.
   */
  id: z.string(),

  /**
   * Data of the indicator.
   */
  attributes: z.object({
    /**
     * When REData last recalculated the data of the first month of the values, absent when what it
     * gives is not a date.
     */
    'last-update': z.iso.datetime({ offset: true }).optional().catch(undefined),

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
});

/**
 * Group of indicators, in the widgets that have them in groups.
 */
const groupSchema = z.object({
  /**
   * Data of the group.
   */
  attributes: z.object({
    /**
     * Indicators of the group, empty when none has data.
     */
    content: z.array(indicatorSchema),
  }),
});

/**
 * Body of a widget.
 */
export const bodySchema = z.object({
  /**
   * Indicators of the widget, on their own or in groups.
   */
  included: z.array(z.union([indicatorSchema, groupSchema])),
});

/**
 * Body of a widget.
 */
export type Body = Readonly<z.infer<typeof bodySchema>>;
