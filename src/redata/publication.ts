import { isCommunity } from './model.ts';
import type { Query } from './model.ts';
import { findMissing, getLastYear } from './periods.ts';
import type { Point } from './periods.ts';

/**
 * Finds the first day whose data may not be there yet.
 *
 * @param query - Region, period and granularity of the data.
 * @param today - Current day.
 * @param requestPoints - Requests the points of the same data for another query.
 * @returns The day, as YYYY-MM-DD: the points that reach it are partial.
 * @throws {Error} If REData fails.
 */
export const findPendingDay = async (
  query: Query,
  today: string,
  requestPoints: (query: Query) => Promise<readonly Point[]>,
) => {
  const { region, period, granularity } = query;
  const lastYear = getLastYear(today);
  const coversLastYear = period.start <= lastYear.start && period.end >= lastYear.end;

  if (!isCommunity(region) || granularity !== 'year' || !coversLastYear) {
    return today;
  }

  // Communities are published months late. Until then, REData gives a year that is over with the sum
  // of its published months, and only the months tell.
  const months = await requestPoints({ region, period: lastYear, granularity: 'month' });
  const [pending] = findMissing(lastYear, 'month', months);

  return pending?.start ?? today;
};

/**
 * Creates the error for a query that has no data.
 *
 * @param query - Region and period with no data.
 * @param data - Data asked for.
 * @returns The error, to be thrown.
 */
export const noDataError = (query: Query, data: 'demand' | 'generation') => {
  const { region, period } = query;
  const reason = isCommunity(region)
    ? ' It may not be published yet: autonomous communities are published a few months late.'
    : '';

  return new Error(
    `There is no ${data} data for "${region}" from ${period.start} to ${period.end}.${reason} Use earlier dates.`,
  );
};
