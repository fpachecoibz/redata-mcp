import { z } from 'zod';

/**
 * Values of an indicator over time, in order.
 */
export const valuesSchema = z.array(
  z.object({
    /**
     * The figure, in the unit of the indicator.
     */
    value: z.number(),

    /**
     * Start of the point, or moment of the peak, with milliseconds and the Madrid offset.
     */
    datetime: z.iso.datetime({ offset: true }),
  }),
);

/**
 * Values of an indicator over time, in order.
 */
export type Values = ReadonlyArray<Readonly<z.infer<typeof valuesSchema>[number]>>;
