import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { firstDayOf, splitByYear } from '../shared/periods.ts';
import { findFirstRecentDay } from '../shared/publication.ts';

const findEarliest = (day: string, otherDay: string) => (day < otherDay ? day : otherDay);

/**
 * Plans the ranges of days to request to cover a period, each with some published day, because
 * REData fails as if it were down when a range of Ceuta or Melilla has none.
 *
 * @param period - Range of days to cover.
 * @param granularity - Size of each point.
 * @param today - Current day.
 * @returns The ranges, in order, which can start before the period and end today at the latest.
 */
export const planRanges = (period: Period, granularity: Granularity, today: string) => {
  const firstRecentDay = findFirstRecentDay(today);

  const range = {
    start: findEarliest(period.start, firstDayOf(firstRecentDay, granularity)),
    end: findEarliest(period.end, today),
  };

  return splitByYear(range, firstRecentDay);
};
