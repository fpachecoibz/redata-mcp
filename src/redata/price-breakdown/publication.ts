import { addDays, firstDayOf, lastDayOf } from '../shared/periods.ts';
import type { PriceBreakdownQuery } from './monthly-prices.ts';

const dayOfPublication = 11;

/**
 * Finds the last day that can be published, because no month is before it ends.
 *
 * @param today - Current day.
 * @returns The last day of the month before the current one, as YYYY-MM-DD.
 */
export const findLastFinishedDay = (today: string) => addDays(firstDayOf(today, 'month'), -1);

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
