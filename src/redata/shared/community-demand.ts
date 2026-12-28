import { firstDayOf, getLastYear, splitByPoint } from './periods.ts';
import type { Point } from './periods.ts';

/**
 * Finds the months of an autonomous community that do not have all their demand yet: the current one,
 * and those without the exchanges that REData calculates the demand with.
 *
 * @param monthsWithExchanges - Months with exchanges since `start`.
 * @param today - Current day.
 * @param start - First day of the months to look at, that of last year by default.
 * @returns The first day of each of those months since `start`, in order.
 */
export const findMonthsWithPendingDemand = (
  monthsWithExchanges: readonly Point[],
  today: string,
  start = getLastYear(today).start,
) => {
  const currentMonth = firstDayOf(today, 'month');
  const withExchanges = new Set(monthsWithExchanges.map(({ day }) => day));

  return splitByPoint({ start, end: today }, 'month')
    .map((month) => month.start)
    .filter((month) => month === currentMonth || !withExchanges.has(month));
};
