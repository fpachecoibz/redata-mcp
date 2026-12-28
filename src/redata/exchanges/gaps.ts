import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, firstDayOf, overlapsPoint } from '../shared/periods.ts';
import type { Country } from './country.schema.ts';
import type { Exchanges } from './exchanges.schema.ts';
import type { Flow } from './flows.ts';

/**
 * Run of days with no data of a country.
 */
type Gap = Exchanges['missing'][number];

/**
 * Days that the data of a country or a line should cover, and what is known of their publication.
 */
export type ExpectedDays = Readonly<{
  /**
   * Range of days to cover.
   */
  period: Period;

  /**
   * Size of the points that cover it.
   */
  granularity: Granularity;

  /**
   * First day whose data may not be published yet.
   */
  firstRecentDay: string;

  /**
   * First day not published yet.
   */
  firstPendingDay: string | undefined;
}>;

/**
 * Finds the parts of a period with no data of a country, or of one of its lines.
 *
 * @param country - Country to look at.
 * @param flows - Flows of that country, or of the line, in the period.
 * @param expected - Days that the flows should cover.
 * @returns The gaps, in order, with the days in a row joined while the flow and the reason are the
 * same.
 */
export const findGaps = (
  country: Country,
  flows: readonly Flow[],
  expected: ExpectedDays,
): readonly Gap[] => {
  const { period, granularity, firstRecentDay, firstPendingDay } = expected;

  const pointsOf = (direction: Flow['direction']) =>
    new Set(flows.filter((flow) => flow.direction === direction).map(({ day }) => day));

  const imports = pointsOf('imports');
  const exports = pointsOf('exports');

  const mayHideDaysNotPublished = granularity !== 'day';

  const isPending = (day: string) =>
    mayHideDaysNotPublished && firstPendingDay !== undefined && day >= firstPendingDay;

  const findMissingFlow = (day: string) => {
    const point = firstDayOf(day, granularity);
    const hasImports = !isPending(day) && imports.has(point);
    const hasExports = !isPending(day) && exports.has(point);

    if (hasImports) {
      return hasExports ? undefined : 'exports';
    }

    return hasExports ? 'imports' : 'both';
  };

  const gaps: Gap[] = [];
  let gap: Gap | undefined;

  for (let day = period.start; day <= period.end; day = addDays(day, 1)) {
    const flow = findMissingFlow(day);
    const reason = day >= firstRecentDay ? 'not_published_yet' : 'no_data';

    if (!flow) {
      gap = undefined;
    } else if (gap?.flow === flow && gap.reason === reason) {
      gap.end = day;
    } else {
      gap = { country, flow, start: day, end: day, reason };
      gaps.push(gap);
    }
  }

  return gaps;
};

/**
 * Tells whether a point does not have all its data yet.
 *
 * @param day - First day of the point.
 * @param granularity - Size of the point.
 * @param gaps - Gaps of the period.
 * @param pendingDays - Days that are not whole yet, as YYYY-MM-DD.
 * @returns Whether some of its days are not published yet, or are not whole.
 */
export const isPartial = (
  day: string,
  granularity: Granularity,
  gaps: readonly Gap[],
  pendingDays: readonly string[],
) =>
  pendingDays.some((pendingDay) => firstDayOf(pendingDay, granularity) === day) ||
  gaps.some((gap) => gap.reason === 'not_published_yet' && overlapsPoint(gap, day, granularity));
