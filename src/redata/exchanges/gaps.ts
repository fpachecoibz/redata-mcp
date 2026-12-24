import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, firstDayOf, lastDayOf } from '../shared/periods.ts';
import type { Country } from './country.schema.ts';
import type { Exchanges } from './exchanges.schema.ts';
import type { Flow } from './flows.ts';

/**
 * Run of days with no data of a country.
 */
type Gap = Exchanges['missing'][number];

/**
 * Days that the data of a country should cover, and what is known of their publication.
 */
type ExpectedDays = Readonly<{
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

const gapThatTheYear2003Hides: Period = { start: '1998-01-01', end: '2003-10-31' };

const isInHiddenGap = (country: Country, day: string) =>
  country === 'morocco' &&
  day >= gapThatTheYear2003Hides.start &&
  day <= gapThatTheYear2003Hides.end;

/**
 * Finds the parts of a period with no data of a country.
 *
 * @param country - Country to look at.
 * @param flows - Flows of that country in the period.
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

  const isPending = (day: string) => firstPendingDay !== undefined && day >= firstPendingDay;

  const findMissingFlow = (day: string) => {
    const point = firstDayOf(day, granularity);
    const pointCoversDay = !isPending(day) && !isInHiddenGap(country, day);
    const hasImports = pointCoversDay && imports.has(point);
    const hasExports = pointCoversDay && exports.has(point);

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
 * @returns Whether some of its days are not published yet.
 */
export const isPartial = (day: string, granularity: Granularity, gaps: readonly Gap[]) =>
  gaps.some(
    ({ reason, start, end }) =>
      reason === 'not_published_yet' && start <= lastDayOf(day, granularity) && end >= day,
  );
