import { addDays, firstDayOf, lastDayOf } from '../shared/periods.ts';
import type { Point } from '../shared/periods.ts';
import { findFirstRecentDay, findLastFinishedDay } from '../shared/publication.ts';
import type { PriceBreakdownQuery } from './published-prices.ts';

const dayOfPublication = 11;

/**
 * Tells whether the figures of a year can cover only some of its months, because REData calculated
 * them before the last one was published.
 *
 * @param year - Any day of the year.
 * @param updatedOn - Day on which REData last calculated the figures.
 * @returns Whether its last month was still to be published on that day.
 */
export const canLackMonths = (year: string, updatedOn: string) =>
  addDays(updatedOn, -dayOfPublication) <= lastDayOf(year, 'year');

const findUsualFirstPendingMonth = (today: string) =>
  firstDayOf(addDays(today, -dayOfPublication), 'month');

/**
 * Finds the first month that is not published yet: the one after the last with data, or the one that
 * the usual delay gives when that data does not reach the last weeks.
 *
 * @param monthsWithData - Months with some data, in order.
 * @param today - Current day.
 * @returns The first day of the month, as YYYY-MM-DD.
 */
export const findFirstPendingMonth = (monthsWithData: readonly Point[], today: string) => {
  const lastMonth = monthsWithData.at(-1);
  const nextMonth = lastMonth && addDays(lastDayOf(lastMonth.day, 'month'), 1);
  const firstRecentMonth = firstDayOf(findFirstRecentDay(today), 'month');

  return nextMonth && nextMonth >= firstRecentMonth ? nextMonth : findUsualFirstPendingMonth(today);
};

const findLastDayToAskFor = ({ period, granularity }: PriceBreakdownQuery, today: string) => {
  const firstPendingDay = findUsualFirstPendingMonth(today);
  const firstDayWithoutData = period.start < firstPendingDay ? period.start : firstPendingDay;

  return lastDayOf(addDays(firstDayWithoutData, -1), granularity);
};

/**
 * Creates the error for a period with no month or year published.
 *
 * @param query - Period with no data, and granularity asked for.
 * @param today - Current day.
 * @returns The error, to be thrown.
 */
export const noBreakdownError = (query: PriceBreakdownQuery, today: string) => {
  const { period, granularity } = query;
  const { start, end } = period;
  const noData = `There is no price breakdown from ${start} to ${end}`;
  const mayBePending = lastDayOf(start, granularity) >= findLastFinishedDay(today);

  return new Error(
    mayBePending
      ? `${noData} yet. Each month is published around the ${dayOfPublication}th of the next one. Use an earlier period, which can end on ${findLastDayToAskFor(query, today)} at the latest.`
      : `${noData}. Use other dates.`,
  );
};
