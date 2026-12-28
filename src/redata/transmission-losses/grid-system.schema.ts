import type { z } from 'zod';

import { gridRegionSchema } from '../shared/grid-region.schema.ts';

/**
 * Electricity system with data on its transmission grid, which is a part of that of Spain.
 */
export const gridSystemSchema = gridRegionSchema.exclude(['spain']);

/**
 * Electricity system with data on its transmission grid, which is a part of that of Spain.
 */
export type GridSystem = z.infer<typeof gridSystemSchema>;
