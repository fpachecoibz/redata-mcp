import { z } from 'zod';

/**
 * Technology that stores electricity.
 */
export const storageTechnologySchema = z.enum(['pumped_hydro', 'batteries']);

/**
 * Technology that stores electricity.
 */
export type StorageTechnology = z.infer<typeof storageTechnologySchema>;
