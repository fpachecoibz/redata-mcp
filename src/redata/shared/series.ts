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
  indicators: readonly Indicator[],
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
