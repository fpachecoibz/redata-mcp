import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { requestIndicators } from '../shared/request.ts';
import { requestGeneration } from '../shared/technology-generation.ts';
import { joinByPoint } from '../shared/technology-points.ts';
import type { TechnologyPoint } from '../shared/technology-points.ts';
import type { EmissionsRegion } from './emissions-region.schema.ts';
import type { EmittingTechnology } from './emitting-technology.schema.ts';
import { correctNationalCoal } from './national-coal.ts';
import { planRanges } from './ranges.ts';

/**
 * Region, period and granularity of the emissions to get.
 */
export type EmissionsQuery = Readonly<{
  /**
   * Part of Spain the emissions are about.
   */
  region: EmissionsRegion;

  /**
   * Range of days the emissions cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: Granularity;
}>;

/**
 * Emissions of a region, and the generation they come from.
 */
export type Series = Readonly<{
  /**
   * Tonnes emitted in each point that has data, in order.
   */
  emissions: readonly TechnologyPoint[];

  /**
   * Electricity generated in each point that has data.
   */
  generation: readonly TechnologyPoint[];
}>;

const codes: Readonly<Record<EmittingTechnology, string>> = {
  coal: '10315',
  fuel_and_gas: '10316',
  internal_combustion: '10357',
  gas_turbine: '1583',
  steam_turbine: '1584',
  combined_cycle: '1587',
  cogeneration: '10317',
  non_renewable_waste: '10318',
};

const requestEmissions = async (query: EmissionsQuery) => {
  const indicators = await requestIndicators(
    'generacion/no-renovables-detalle-emisiones-CO2',
    query,
  );

  return joinByPoint(indicators, { total: 'tCO2 eq.', technologies: codes });
};

/**
 * Requests the emissions of a region, and the generation they come from, to REData.
 *
 * @param query - Region, period and granularity.
 * @param today - Current day.
 * @returns The emissions and the generation, which can start before the period.
 * @throws {Error} If REData fails.
 */
export const requestSeries = async (query: EmissionsQuery, today: string): Promise<Series> => {
  const { region, granularity } = query;

  const queries = planRanges(query.period, granularity, today).map((period) => ({
    region,
    period,
    granularity,
  }));

  const [emissionsByRange, generationByRange] = await Promise.all([
    Promise.all(queries.map(requestEmissions)),
    Promise.all(queries.map(requestGeneration)),
  ]);

  const emissions = emissionsByRange.flat().toSorted((a, b) => a.day.localeCompare(b.day));
  const generation = generationByRange.flat();

  return {
    emissions: region === 'spain' ? correctNationalCoal(emissions, generation) : emissions,
    generation,
  };
};
