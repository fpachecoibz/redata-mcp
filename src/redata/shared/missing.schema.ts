import { z } from 'zod';

import { periodSchema } from './period.schema.ts';

/**
 * Parts of a period with no data, in order.
 */
export const missingSchema = z
  .array(periodSchema)
  .describe(
    'Parts of the period with no data, such as future dates or months not published yet. Empty when nothing is missing.',
  );
