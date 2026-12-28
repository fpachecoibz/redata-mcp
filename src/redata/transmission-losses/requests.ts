import type { Granularity } from '../shared/granularity.schema.ts';
import type { GridRegion } from '../shared/grid-region.schema.ts';
import { maxPoints } from '../shared/limits.ts';
import type { Period } from '../shared/period.schema.ts';
import { countPoints, splitByYears } from '../shared/periods.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Indicator } from '../shared/request.ts';
import { takeByDay } from '../shared/series.ts';
import type { GridSystem } from './grid-system.schema.ts';
import type { Ranges } from './ranges.ts';
import type { Figures, SystemFigures } from './systems.ts';

/**
 * Region, period and granularity of the losses to get.
 */
export type TransmissionLossesQuery = Readonly<{
  /**
   * Part of Spain where the grid is.
   */
  region: GridRegion;

  /**
   * Range of days the losses cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: Granularity;
}>;

/**
 * Requests a range of days, with one request or with several.
 */
type RequestRange = (
  widget: string,
  query: TransmissionLossesQuery,
) => Promise<ReadonlyArray<Pick<Indicator, 'id' | 'points'>>>;

const widget = 'demanda/perdidas-transporte';

const requestFigures = async (
  region: GridRegion,
  ranges: Ranges,
  requestMonths: RequestRange,
  requestDays: RequestRange,
) => {
  const answers = await Promise.all([
    ...ranges.months.map(async (period) =>
      requestMonths(widget, { region, period, granularity: 'month' }),
    ),
    ...ranges.days.map(async (period) =>
      requestDays(widget, { region, period, granularity: 'day' }),
    ),
  ]);

  const indicators = answers.flat();
  const losses = takeByDay(indicators, '1579');
  const demand = takeByDay(indicators, '10297');

  return (day: string): Figures => ({ losses: losses.get(day), demand: demand.get(day) });
};

/**
 * Requests the losses and the demand of the region asked for.
 *
 * @param region - Part of Spain.
 * @param ranges - Ranges to request.
 * @param granularity - Size of the points of the answer.
 * @returns A function that finds the figures by the first day of their month, or by their day.
 * @throws {Error} If REData fails.
 */
export const requestRegion = async (region: GridRegion, ranges: Ranges, granularity: Granularity) =>
  requestFigures(
    region,
    ranges,
    requestIndicatorsInParts,
    granularity === 'day' ? requestIndicatorsInParts : requestIndicators,
  );

const splitIfTooLong = (months: Period) =>
  countPoints(months, 'month') > maxPoints.month
    ? splitByYears(months, maxPoints.month / 12)
    : [months];

/**
 * Requests the losses and the demand of an island system, to know what is in the figures of Spain.
 * It takes the fewest requests, because the islands answer sooner than Spain.
 *
 * @param system - Island system.
 * @param ranges - Ranges to request.
 * @returns A function that finds the figures by the first day of their month, or by their day.
 * @throws {Error} If REData fails.
 */
export const requestIsland = async (system: GridSystem, ranges: Ranges) => {
  const findFigures = await requestFigures(
    system,
    { months: ranges.months.flatMap(splitIfTooLong), days: ranges.days },
    requestIndicators,
    requestIndicators,
  );

  return (day: string): SystemFigures => ({ system, ...findFigures(day) });
};
