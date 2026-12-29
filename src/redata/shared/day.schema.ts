import { z } from 'zod';

/**
 * Day, as YYYY-MM-DD, without the long `pattern` that Zod would add to the schemas of the tools.
 */
export const daySchema = z.iso.date().meta({ pattern: undefined });
