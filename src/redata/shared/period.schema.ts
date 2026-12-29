import { z } from 'zod';

import { daySchema } from './day.schema.ts';

/**
 * Range of days, in Madrid time.
 */
export const periodSchema = z
  .object({
    /**
     * First day, as YYYY-MM-DD.
     */
    start: daySchema.describe('First day, as YYYY-MM-DD.'),

    /**
     * Last day, included, as YYYY-MM-DD.
     */
    end: daySchema.describe('Last day, included, as YYYY-MM-DD.'),
  })
  .refine(({ start, end }) => start <= end, { error: '"end" must not be before "start".' })
  .describe('Range of days, in Madrid time.');

/**
 * Range of days, in Madrid time.
 */
export type Period = Readonly<z.infer<typeof periodSchema>>;
