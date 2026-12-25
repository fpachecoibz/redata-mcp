import { checkQuery } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import { findMissing, getToday, lastDayOf } from '../shared/periods.ts';
import { findPendingDay, noDataError } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestByYear } from '../shared/request-by-year.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Demand } from './demand.schema.ts';

/**
 * Region, period and granularity of the demand to get.
 */
export type DemandQuery = Query;

const series = {
  name: 'Demand',
  communityStart: { month: '2011-01-01', year: '2011-01-01' },
} as const;

const requestPoints = async (query: Query) => {
  const demandId = isCommunity(query.region) ? '10339' : '10297';
  const indicators = await requestIndicators('demanda/evolucion', query);

  return indicators.find(({ id }) => id === demandId)?.points ?? [];
};

/**
 * Gets the electricity consumed in a region over a period.
 *
 * @param query - Region, period and granularity.
 * @returns The demand, in MWh.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getDemand = async (query: DemandQuery): Promise<Demand> => {
  const { period, granularity } = query;
  const dayOfRequest = getToday();

  checkQuery(query, dayOfRequest, series);

  const [points, pendingDay] = await Promise.all([
    requestByYear(query, requestPoints),
    findPendingDay(query, dayOfRequest, requestPoints),
  ]);

  if (points.length === 0) {
    throw noDataError(query, 'demand');
  }

  return {
    ...query,
    unit: 'MWh',
    total: sum(points.map(({ value }) => value)),
    points: points.map(({ day, time, value }) =>
      lastDayOf(day, granularity) >= pendingDay
        ? { time, demand: value, partial: true }
        : { time, demand: value },
    ),
    missing: findMissing(period, granularity, points),
  };
};
