import { z } from 'zod';

/**
 * Way of generating electricity.
 */
export const technologySchema = z.enum([
  'hydro',
  'wind',
  'solar_photovoltaic',
  'solar_thermal',
  'hydro_wind',
  'biofuels',
  'other_renewables',
  'renewable_waste',
  'nuclear',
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
 * Way of generating electricity.
 */
export type Technology = z.infer<typeof technologySchema>;
