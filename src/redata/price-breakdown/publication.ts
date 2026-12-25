import { addDays, firstDayOf, lastDayOf } from '../shared/periods.ts';
import { findLastFinishedDay } from '../shared/publication.ts';
import type { PriceBreakdownQuery } from './monthly-prices.ts';

const dayOfPublication = 11;

const findLastDayToAskFor = ({ period, granularity }: PriceBreakdownQuery, today: string) => {
  const firstPendingDay = firstDayOf(addDays(today, -dayOfPublication), 'month');
  const firstDayWithoutData = period.start < firstPendingDay ? period.start : firstPendingDay;

  return lastDayOf(addDays(firstDayWithoutData, -1), granularity);
};

/**
 * Creates the error for a period with no month published.
 *
 * @param query - Period with no data, and granularity asked for.
 * @param today - Current day.
 * @returns The error, to be thrown.
 */
export const noBreakdownError = (query: PriceBreakdownQuery, today: string) => {
  const { start, end } = query.period;
  const noData = `There is no price breakdown from ${start} to ${end}`;
  const mayBePending = start >= firstDayOf(findLastFinishedDay(today), 'month');

  return new Error(
    mayBePending
      ? `${noData} yet. Each month is published around the ${dayOfPublication}th of the next one. Use an earlier period, which can end on ${findLastDayToAskFor(query, today)} at the latest.`
      : `${noData}. Use other dates.`,
  );
};
