import { z } from 'zod';

import { timeSchema } from './time.schema.ts';

/**
 * Runs of hours with no data, in order.
 */
export const missingHoursSchema = z.array(
  z.object({
    /**
     * Start of the first hour with no data.
     */
    firstHour: timeSchema.describe(
      'Start of the first hour with no data, in ISO 8601 with the Madrid offset.',
    ),

    /**
     * Start of the last hour with no data.
     */
    lastHour: timeSchema.describe(
      'Start of the last hour with no data, included, in ISO 8601 with the Madrid offset.',
    ),
  }),
);
