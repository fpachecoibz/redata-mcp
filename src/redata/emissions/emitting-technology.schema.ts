import type { z } from 'zod';

import { technologySchema } from '../shared/technology.schema.ts';

/**
 * Way of generating electricity that emits CO2.
 */
export const emittingTechnologySchema = technologySchema.extract([
  'coal',
  'fuel_and_gas',
  'internal_combustion',
  'gas_turbine',
  'steam_turbine',
  'combined_cycle',
  'cogeneration',
  'non_renewable_waste',
]);

/**
 * Way of generating electricity that emits CO2.
 */
export type EmittingTechnology = z.infer<typeof emittingTechnologySchema>;
