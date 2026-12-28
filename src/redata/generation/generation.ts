import { asCall } from '../shared/call.ts';
import { hasDetailedPoints } from '../shared/detail.ts';
import { checkQuery } from '../shared/limits.ts';
import { sum, toPercentage } from '../shared/numbers.ts';
import { findMissing, findPointsWith, getToday } from '../shared/periods.ts';
import { noDataError } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import { requestGeneration } from '../shared/technology-generation.ts';
import { sumByTechnology } from '../shared/technology-points.ts';
import type { TechnologyPoint } from '../shared/technology-points.ts';
import type { Technology } from '../shared/technology.schema.ts';
import type { GenerationGranularity } from './generation-granularity.schema.ts';
import type { Generation } from './generation.schema.ts';
import { getHourlyGeneration } from './hourly-generation.ts';
import { requestPendingGeneration } from './publication.ts';

/**
 * Region, period and granularity of the generation to get.
 */
export type GenerationQuery = Omit<Query, 'granularity'> &
  Readonly<{
    /**
     * Size of each point.
     */
    granularity: GenerationGranularity;
  }>;

const dataSeries = {
  name: 'Generation',
  communityStart: { month: '2013-01-01', year: '2011-01-01' },
} as const;

const isRenewable: Readonly<Record<Technology, boolean>> = {
  hydro: true,
  wind: true,
  solar_photovoltaic: true,
  solar_thermal: true,
  hydro_wind: true,
  biofuels: true,
  other_renewables: true,
  renewable_waste: true,
  nuclear: false,
  coal: false,
  fuel_and_gas: false,
  internal_combustion: false,
  gas_turbine: false,
  steam_turbine: false,
  combined_cycle: false,
  cogeneration: false,
  non_renewable_waste: false,
};

const isEmissionFree: Readonly<Record<Technology, boolean>> = {
  ...isRenewable,
  nuclear: true,
};

const sumOf = (
  points: readonly TechnologyPoint[],
  isIncluded: Readonly<Record<Technology, boolean>>,
) =>
  sum(
    points
      .flatMap(({ parts }) => parts)
      .filter(({ technology }) => isIncluded[technology])
      .map(({ value }) => value),
  );

const addUp = (points: readonly TechnologyPoint[]) => {
  const total = sum(points.map((point) => point.total));
  const renewable = sumOf(points, isRenewable);
  const emissionFree = sumOf(points, isEmissionFree);

  return {
    total,
    renewable,
    renewablePercentage: toPercentage(renewable, total),
    emissionFree,
    emissionFreePercentage: toPercentage(emissionFree, total),
    technologies: Object.fromEntries(sumByTechnology(points)),
  };
};

const getGenerationByDayOrLonger = async (query: Query): Promise<Generation> => {
  const { period, granularity } = query;
  const dayOfRequest = getToday();

  checkQuery(query, dayOfRequest, dataSeries);

  const [points, pendingDays] = await Promise.all([
    requestGeneration(query),
    requestPendingGeneration(query, dayOfRequest),
  ]);

  if (points.length === 0) {
    throw noDataError(query, 'generation');
  }

  const isDetailed = hasDetailedPoints(period, granularity);
  const pendingPoints = findPointsWith(pendingDays, granularity);

  return {
    ...query,
    unit: 'MWh',
    ...addUp(points),
    points: points.map((point) => {
      const { technologies: byTechnology, ...figures } = addUp([point]);

      return {
        time: point.time,
        ...figures,
        ...(isDetailed && { technologies: byTechnology }),
        ...((point.isUnfinished || pendingPoints.has(point.day)) && { partial: true }),
      };
    }),
    missing: findMissing(period, granularity, points),
  };
};

/**
 * Gets the electricity generated in a region over a period, by technology except by hour.
 *
 * @param query - Region, period and granularity.
 * @returns The generation, in MWh.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getGeneration = asCall(async (query: GenerationQuery): Promise<Generation> => {
  const { region, period, granularity } = query;

  return granularity === 'hour'
    ? getHourlyGeneration(region, period)
    : getGenerationByDayOrLonger({ region, period, granularity });
});
