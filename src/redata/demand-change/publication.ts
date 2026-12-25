import { requestDemand } from '../shared/demand-points.ts';
import { addDays, firstDayOf, lastDayOf } from '../shared/periods.ts';
import { findLastFinishedDay } from '../shared/publication.ts';
import type { DemandChangeQuery } from './demand-change-query.ts';

const maxDaysToPublish = 10;

/**
 * Requests how far the changes in demand are published. A month just finished has figures before all
 * its days have data, and they are wrong until then.
 *
 * @param query - Region and period of the changes.
 * @param today - Current day.
 * @returns The last day of the last month published, as YYYY-MM-DD. For a period that ends before the
 * last month finished, it is the end of that month, without checking it.
 * @throws {Error} If REData fails.
 */
export const requestLastPublishedDay = async (query: DemandChangeQuery, today: string) => {
  const { region, period } = query;
  const lastFinishedDay = findLastFinishedDay(today);

  if (period.end < lastFinishedDay || today > addDays(lastFinishedDay, maxDaysToPublish)) {
    return lastFinishedDay;
  }

  const demand = await requestDemand({
    region,
    period: { start: lastFinishedDay, end: lastFinishedDay },
    granularity: 'day',
  });

  return demand.length > 0 ? lastFinishedDay : addDays(firstDayOf(lastFinishedDay, 'month'), -1);
};

const toMonth = (day: string) => day.slice(0, 7);

/**
 * Creates the error for a period with no month published.
 *
 * @param query - Period with no data, and region and granularity asked for.
 * @param lastPublishedDay - Last day of the last month published.
 * @param today - Current day.
 * @returns The error, to be thrown.
 */
export const noChangeError = (
  query: DemandChangeQuery,
  lastPublishedDay: string,
  today: string,
) => {
  const { region, period, granularity } = query;
  const { start, end } = period;
  const noData = `There is no data on the change in demand of "${region}" from ${start} to ${end}`;
  const mayBePending = start >= firstDayOf(findLastFinishedDay(today), 'month');

  if (!mayBePending) {
    return new Error(`${noData}. Use other dates.`);
  }

  const dayBefore = addDays(start, -1);
  const lastDay = dayBefore < lastPublishedDay ? dayBefore : lastPublishedDay;
  const endOfNextMonth = lastDayOf(addDays(lastDay, 1), 'month');

  return new Error(
    `${noData} yet. The last month available is ${toMonth(lastDay)}, and the next one, ${toMonth(endOfNextMonth)}, comes a few days after its last day, ${endOfNextMonth}. Use an earlier period, which can end on ${lastDayOf(lastDay, granularity)} at the latest.`,
  );
};
