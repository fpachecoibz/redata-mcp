import { dayOf } from './hours.ts';
import type { Period } from './period.schema.ts';
import { splitByPoint } from './periods.ts';
import type { Region } from './region.schema.ts';
import { requestIndicators } from './request.ts';
import type { Indicator } from './request.ts';

/**
 * What the metered demand is asked for.
 */
type MeteredQuery = Readonly<{
  /**
   * Spain or an electricity system.
   */
  region: Region;

  /**
   * Range of days the data covers.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: 'hour' | 'day';
}>;

/**
 * Demand of an hour or a day.
 */
type MeteredPoint = Indicator['points'][number] &
  Readonly<{
    /**
     * Whether its day was over at the last update of REData.
     */
    isWhole: boolean;
  }>;

const requestOneMonth = async (
  query: MeteredQuery,
  today: string,
): Promise<readonly MeteredPoint[]> => {
  const indicators = await requestIndicators('demanda/evolucion', query);
  const demand = indicators.find(({ id }) => id === '10297');
  const dayOfLastUpdate = demand?.lastUpdate ? dayOf(demand.lastUpdate) : today;

  return (demand?.points ?? []).map(({ day, time, value }) => ({
    day,
    time,
    value,
    isWhole: day < dayOfLastUpdate,
  }));
};

/**
 * Requests the demand by hour or by day, with a request per month, because REData only gives the last
 * update of the first month of each request.
 *
 * @param query - Region, period and granularity.
 * @param today - Current day.
 * @returns The points that have data, in MWh and in order.
 * @throws {Error} If REData fails.
 */
export const requestMeteredDemand = async (
  query: MeteredQuery,
  today: string,
): Promise<readonly MeteredPoint[]> => {
  const months = splitByPoint(query.period, 'month').filter(({ start }) => start <= today);

  const pointsByMonth = await Promise.all(
    months.map(async (month) => requestOneMonth({ ...query, period: month }, today)),
  );

  return pointsByMonth.flat();
};
