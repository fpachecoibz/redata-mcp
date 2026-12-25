import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { firstDayOf } from '../shared/periods.ts';

const findEarliest = (day: string, otherDay: string) => (day < otherDay ? day : otherDay);

/**
 * Plans the range of days to request to cover a period, with some published day, because REData fails
 * as if it were down when a range of Ceuta or Melilla has none.
 *
 * @param period - Range of days to cover.
 * @param granularity - Size of each point.
 * @param firstRecentDay - First day that may not be published yet.
 * @param today - Current day.
 * @returns The range, which can start before the period and ends today at the latest.
 */
export const planRange = (
  period: Period,
  granularity: Granularity,
  firstRecentDay: string,
  today: string,
): Period => ({
  start: findEarliest(period.start, firstDayOf(firstRecentDay, granularity)),
  end: findEarliest(period.end, today),
});
