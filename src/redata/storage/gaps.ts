import type { Granularity } from '../shared/granularity.schema.ts';
import { addDays, firstDayOf, overlapsPoint } from '../shared/periods.ts';
import type { Query } from '../shared/query.ts';
import type { BalancePoint } from './balance.ts';
import type { BalancePublication } from './publication.ts';
import type { StorageTechnology } from './storage-technology.schema.ts';
import type { Storage } from './storage.schema.ts';

/**
 * Run of days with no data of a technology.
 */
type Gap = Storage['missing'][number];

/**
 * Finds the parts of a period with no data of a technology.
 *
 * @param technology - Technology to look at.
 * @param query - Period to cover, and granularity of the points that cover it.
 * @param points - Points of the period.
 * @param publication - Point that the publication has reached, absent when all is published.
 * @returns The gaps, in order, with the days in a row joined while the flow and the reason are the
 * same.
 */
export const findGaps = (
  technology: StorageTechnology,
  query: Query,
  points: readonly BalancePoint[],
  publication: BalancePublication | undefined,
): readonly Gap[] => {
  const { period, granularity } = query;
  const firstPendingDay = publication?.firstPendingDays[technology];

  const directionsByPoint = new Map(
    points.map(({ day, flows }) => [
      day,
      new Set(
        flows.filter((flow) => flow.technology === technology).map(({ direction }) => direction),
      ),
    ]),
  );

  const findMissingFlow = (day: string) => {
    const directions = directionsByPoint.get(firstDayOf(day, granularity));

    if (directions?.has('delivered')) {
      return directions.has('consumed') ? undefined : 'consumed';
    }

    return directions?.has('consumed') ? 'delivered' : 'both';
  };

  const gaps: Gap[] = [];
  let gap: Gap | undefined;

  for (let day = period.start; day <= period.end; day = addDays(day, 1)) {
    const isPending = firstPendingDay !== undefined && day >= firstPendingDay;
    const flow = isPending ? 'both' : findMissingFlow(day);
    const reason = isPending ? 'not_published_yet' : 'no_data';

    if (!flow) {
      gap = undefined;
    } else if (gap?.flow === flow && gap.reason === reason) {
      gap.end = day;
    } else {
      gap = { technology, flow, start: day, end: day, reason };
      gaps.push(gap);
    }
  }

  return gaps;
};

/**
 * Tells whether a point lacks days that are not published yet.
 *
 * @param day - First day of the point.
 * @param granularity - Size of the point.
 * @param gaps - Gaps of the period.
 * @returns Whether some gap of those days is in the point.
 */
export const lacksDays = (day: string, granularity: Granularity, gaps: readonly Gap[]) =>
  gaps.some((gap) => gap.reason === 'not_published_yet' && overlapsPoint(gap, day, granularity));
