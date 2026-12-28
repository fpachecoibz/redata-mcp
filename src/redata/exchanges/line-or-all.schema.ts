import { z } from 'zod';

import { lineSchema } from './line.schema.ts';

/**
 * Power line that crosses the border, or all those with a country.
 */
export const lineOrAllSchema = z
  .enum(['all', ...lineSchema.options])
  .describe('Power line across the border, or "all" of those with a country.');

/**
 * Power line that crosses the border, or all those with a country.
 */
export type LineOrAll = z.infer<typeof lineOrAllSchema>;
