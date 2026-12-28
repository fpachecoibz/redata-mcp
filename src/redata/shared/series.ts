import type { Granularity } from './granularity.schema.ts';
import { firstDayOf, lastDayOf, splitByPoint } from './periods.ts';
import type { Point } from './periods.ts';
import type { Indicator } from './request.ts';

/**
 * Takes the figures of an indicator by the day of their point, to join them with those of others.
 *
 * @param indicators - Indicators of a widget, of one request or of several for different points.
 * @param code - Code of the indicator.
 * @returns The figures as REData gives them, by the first day of their point, as YYYY-MM-DD. None
 * when the indicator has no data.
 */
export const takeByDay = (
  indicators: ReadonlyArray<Pick<Indicator, 'id' | 'points'>>,
  code: string,
): ReadonlyMap<string, number> =>
  new Map(
    indicators
      .filter(({ id }) => id === code)
      .flatMap(({ points }) => points.map(({ day, value }) => [day, value] as const)),
  );

/**
 * Lists the points in which some indicator has data.
 *
 * @param indicators - Indicators, of one or several widgets.
 * @returns The first day and the start of each point, in order.
 */
export const listPoints = (indicators: readonly Indicator[]) =>
  [...new Map(indicators.flatMap(({ points }) => points.map(({ day, time }) => [day, time])))]
    .map(([day, time]) => ({ day, time }))
    .toSorted((a, b) => a.day.localeCompare(b.day));

/**
 * Takes the last month of each point, for the figures that accumulate from one month to the next.
 *
 * @param months - Months with data, in order.
 * @param granularity - Size of the points.
 * @returns One month for each point that has some, in order.
 */
export const takeLastMonthOfEachPoint = <Month extends Point>(
  months: readonly Month[],
  granularity: Granularity,
): readonly Month[] =>
  [...Map.groupBy(months, ({ day }) => firstDayOf(day, granularity)).values()].flatMap(
    (monthsOfPoint) => monthsOfPoint.slice(-1),
  );

/**
 * Lists the months that the figures of several points cover, from the start of each point.
 *
 * @param lastMonths - Last month that each point covers, in order.
 * @param granularity - Size of the points.
 * @returns The first day of each month, in order.
 */
export const listMonths = (
  lastMonths: readonly Point[],
  granularity: Granularity,
): readonly Point[] =>
  lastMonths
    .flatMap(({ day }) =>
      splitByPoint({ start: firstDayOf(day, granularity), end: lastDayOf(day, 'month') }, 'month'),
    )
    .map(({ start }) => ({ day: start }));
