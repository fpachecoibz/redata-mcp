import { z } from 'zod';

/**
 * Country that Spain exchanges electricity with.
 */
export const countrySchema = z
  .enum(['france', 'portugal', 'morocco', 'andorra'])
  .describe('Country that Spain exchanges electricity with.');

/**
 * Country that Spain exchanges electricity with.
 */
export type Country = z.infer<typeof countrySchema>;
