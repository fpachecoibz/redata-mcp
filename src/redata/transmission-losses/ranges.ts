import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, firstDayOf } from '../shared/periods.ts';

const maxDaysToPublish = 180;

/**
 * Finds the first day whose losses may not be published yet, of a month to ask for by day.
 *
 * @param today - Current day.
 * @returns The first day of its month, as YYYY-MM-DD.
 */
export const findFirstRecentDay = (today: string) =>
  firstDayOf(addDays(today, -maxDaysToPublish), 'month');

/**
 * Parts of a period, by how they are asked for.
 */
export type Ranges = Readonly<{
  /**
   * Range of whole months to ask for by month, if any.
   */
  months: readonly Period[];

  /**
   * Range of days to ask for by day, if any.
   */
  days: readonly Period[];
}>;

const toRange = (start: string, end: string): readonly Period[] =>
  start <= end ? [{ start, end }] : [];

/**
 * Plans how to ask for a period, up to today: by month what is published whole, and by day the last
 * months, because a point by month adds up the days it has without telling which ones they are.
 *
 * @param period - Range of days to cover.
 * @param granularity - Size of the points of the answer.
 * @param today - Current day.
 * @returns The ranges, which do not share any day.
 */
export const planRanges = (period: Period, granularity: Granularity, today: string): Ranges => {
  const { start } = period;
  const end = period.end < today ? period.end : today;

  if (granularity === 'day') {
    return { months: [], days: toRange(start, end) };
  }

  const firstRecentDay = findFirstRecentDay(today);
  const lastOldDay = addDays(firstRecentDay, -1);

  return {
    months: toRange(start, end < lastOldDay ? end : lastOldDay),
    days: toRange(start > firstRecentDay ? start : firstRecentDay, end),
  };
};
