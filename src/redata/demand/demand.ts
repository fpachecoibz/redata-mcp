import { asCall } from '../shared/call.ts';
import { requestDemandPublication } from '../shared/demand-publication.ts';
import { checkQuery } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import { findMissing, firstDayOf, getToday } from '../shared/periods.ts';
import { noDataError } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import { isCommunity } from '../shared/regions.ts';
import type { DemandGranularity } from './demand-granularity.schema.ts';
import { requestDemand } from './demand-points.ts';
import type { Demand } from './demand.schema.ts';
import { getHourlyDemand } from './hourly-demand.ts';
import { requestPendingMonths } from './publication.ts';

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

const requestPendingDays = async ({ region, period }: Query, today: string) => {
  if (isCommunity(region)) {
    return requestPendingMonths(region, period, today);
  }

  const { pendingDays } = await requestDemandPublication(region, period, today);

  return pendingDays;
};

const requestPoints = async (query: Query, today: string) => {
  const [points, pendingDays] = await Promise.all([
    requestDemand(query),
    requestPendingDays(query, today),
  ]);

  const pendingPoints = new Set(pendingDays.map((day) => firstDayOf(day, query.granularity)));

  return points.map(({ day, time, value }) => ({
    day,
    time,
    value,
    isWhole: !pendingPoints.has(day),
  }));
};

const getDemandByDayOrLonger = async (query: Query): Promise<Demand> => {
  const { period, granularity } = query;
  const today = getToday();

  checkQuery(query, today, series);

  const points = await requestPoints(query, today);

  if (points.length === 0) {
    throw noDataError(query, 'demand');
  }

  return {
    ...query,
    basis: 'metered',
    unit: 'MWh',
    total: sum(points.map(({ value }) => value)),
    points: points.map(({ time, value, isWhole }) => {
      const demand = sum([value]);

      return isWhole ? { time, demand } : { time, demand, partial: true };
    }),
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
export const getDemand = asCall(async (query: DemandQuery): Promise<Demand> => {
  const { region, period, granularity } = query;

  return granularity === 'hour'
    ? getHourlyDemand(region, period)
    : getDemandByDayOrLonger({ region, period, granularity });
});
