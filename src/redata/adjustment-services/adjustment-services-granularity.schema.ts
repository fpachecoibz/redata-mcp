import type { z } from 'zod';

import { granularitySchema } from '../shared/granularity.schema.ts';

/**
 * Size of each point of the adjustment services.
 */
export const adjustmentServicesGranularitySchema = granularitySchema
  .exclude(['day'])
  .describe('Size of each point.');

/**
 * Size of each point of the adjustment services.
 */
export type AdjustmentServicesGranularity = z.infer<typeof adjustmentServicesGranularitySchema>;
