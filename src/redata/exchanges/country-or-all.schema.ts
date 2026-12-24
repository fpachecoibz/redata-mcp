import { z } from 'zod';

import { countrySchema } from './country.schema.ts';

/**
 * Country that Spain exchanges electricity with, or all of them.
 */
export const countryOrAllSchema = z
  .enum(['all', ...countrySchema.options])
  .describe('Country that Spain exchanges electricity with, or "all" of them.');

/**
 * Country that Spain exchanges electricity with, or all of them.
 */
export type CountryOrAll = z.infer<typeof countryOrAllSchema>;
