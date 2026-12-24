import { z } from 'zod';

/**
 * Start of a point, in ISO 8601 with the Madrid offset.
 */
export const timeSchema = z.iso
  .datetime({ offset: true })
  .describe('Start of the point, in ISO 8601 with the Madrid offset.');
