import { asCall } from '../shared/call.ts';
import { requestDemand } from '../shared/demand-points.ts';
import { checkQuery } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import { findMissing, getToday, lastDayOf } from '../shared/periods.ts';
import { noDataError } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import { isCommunity } from '../shared/regions.ts';
import { getCommunityDemand } from './community-demand.ts';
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

const getSystemDemand = async (query: Query, today: string) => {
  const points = await requestDemand(query);

  if (points.length === 0) {
    throw noDataError(query, 'demand');
  }

  return {
    points,
    firstPendingDay: today,
    missing: findMissing(query.period, query.granularity, points),
  };
};

const getDemandByDayOrLonger = async (query: Query): Promise<Demand> => {
  const { region, granularity } = query;
  const today = getToday();

  checkQuery(query, today, series);

  const { points, firstPendingDay, missing } = isCommunity(region)
    ? await getCommunityDemand({ ...query, region }, today)
    : await getSystemDemand(query, today);

  return {
    ...query,
    basis: 'metered',
    unit: 'MWh',
    total: sum(points.map(({ value }) => value)),
    points: points.map(({ day, time, value }) => {
      const demand = sum([value]);

      return lastDayOf(day, granularity) >= firstPendingDay
        ? { time, demand, partial: true }
        : { time, demand };
    }),
    missing,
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
