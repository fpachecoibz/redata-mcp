import { z } from 'zod';

/**
 * Start of a point, in ISO 8601 with the Madrid offset, without the long `pattern` that Zod would
 * add to the schemas of the tools.
 */
export const timeSchema = z.iso.datetime({ offset: true }).meta({
  pattern: undefined,
  description: 'Start of the point, in ISO 8601 with the Madrid offset.',
});
