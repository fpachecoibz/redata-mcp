import { addDays, lastDayOf } from '../shared/periods.ts';
import { findFirstUnfinishedDay } from '../shared/publication.ts';
import type { AdjustmentServicesQuery } from './published-services.ts';

const findLastDayToAskFor = ({ period, granularity }: AdjustmentServicesQuery, today: string) => {
  const dayBefore = addDays(period.start, -1);
  const lastStartedDay = lastDayOf(today, granularity);

  return dayBefore < lastStartedDay ? dayBefore : lastStartedDay;
};

/**
 * Creates the error for a period with no data on any adjustment service.
 *
 * @param query - Period with no data, and granularity asked for.
 * @param today - Current day.
 * @returns The error, to be thrown.
 */
export const noServicesError = (query: AdjustmentServicesQuery, today: string) => {
  const { period, granularity } = query;
  const { start, end } = period;
  const noData = `There is no data on the adjustment services from ${start} to ${end}`;
  const mayBePending = lastDayOf(start, granularity) >= findFirstUnfinishedDay(today);

  return new Error(
    mayBePending
      ? `${noData} yet. The data of each day can take a couple of days to arrive. Use an earlier period, which can end on ${findLastDayToAskFor(query, today)} at the latest.`
      : `${noData}. Use other dates.`,
  );
};
