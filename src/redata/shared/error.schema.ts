import { z } from 'zod';

/**
 * Body of a failed request.
 */
export const errorSchema = z.object({
  /**
   * The error, alone in the list.
   */
  errors: z.array(
    z.object({
      /**
       * Cause of the error, in Spanish.
       */
      description: z.string(),
    }),
  ),
});
