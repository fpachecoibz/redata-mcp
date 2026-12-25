import { requestDemand } from '../shared/demand-points.ts';
import { checkQuery } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import { findMissing, getToday, lastDayOf } from '../shared/periods.ts';
import { findPendingDay, noDataError } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import { requestByYear } from '../shared/request-by-year.ts';
import type { DemandGranularity } from './demand-granularity.schema.ts';
import type { Demand } from './demand.schema.ts';
import { getHourlyDemand } from './hourly-demand.ts';

/**
 * Region, period and granularity of the demand to get.
 */
export type DemandQuery = Omit<Query, 'granularity'> &
  Readonly<{
    /**
     * Size of each point.
     */
    granularity: DemandGranularity;
  }>;

const series = {
  name: 'Demand',
  communityStart: { month: '2011-01-01', year: '2011-01-01' },
} as const;

const getDemandByDayOrLonger = async (query: Query): Promise<Demand> => {
  const { period, granularity } = query;
  const dayOfRequest = getToday();

  checkQuery(query, dayOfRequest, series);

  const [points, pendingDay] = await Promise.all([
    requestByYear(query, requestDemand),
    findPendingDay(query, dayOfRequest, requestDemand),
  ]);

  if (points.length === 0) {
    throw noDataError(query, 'demand');
  }

  return {
    ...query,
    basis: 'metered',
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

/**
 * Gets the electricity consumed in a region over a period.
 *
 * @param query - Region, period and granularity.
 * @returns The demand, in MWh.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getDemand = async (query: DemandQuery): Promise<Demand> => {
  const { region, period, granularity } = query;

  return granularity === 'hour'
    ? getHourlyDemand(region, period)
    : getDemandByDayOrLonger({ region, period, granularity });
};
