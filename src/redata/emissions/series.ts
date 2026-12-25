import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { findFirstRecentDay } from '../shared/publication.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
import { requestGeneration } from '../shared/technology-generation.ts';
import { joinByPoint } from '../shared/technology-points.ts';
import type { TechnologyPoint } from '../shared/technology-points.ts';
import type { EmissionsRegion } from './emissions-region.schema.ts';
import type { EmittingTechnology } from './emitting-technology.schema.ts';
import { correctNationalCoal } from './national-coal.ts';
import { planRange } from './range.ts';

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

const requestEmissions = async (query: EmissionsQuery, firstRecentDay: string) => {
  const indicators = await requestIndicatorsInParts(
    'generacion/no-renovables-detalle-emisiones-CO2',
    query,
    firstRecentDay,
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
  const { region, period, granularity } = query;
  const firstRecentDay = findFirstRecentDay(today);
  const range = planRange(period, granularity, firstRecentDay, today);

  const [emissions, generation] = await Promise.all([
    requestEmissions({ region, period: range, granularity }, firstRecentDay),
    requestGeneration({ region, period: range, granularity }),
  ]);

  const emissionsInOrder = emissions.toSorted((a, b) => a.day.localeCompare(b.day));

  return {
    emissions:
      region === 'spain' ? correctNationalCoal(emissionsInOrder, generation) : emissionsInOrder,
    generation,
  };
};
