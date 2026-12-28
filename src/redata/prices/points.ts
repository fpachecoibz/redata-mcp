import { dayOf } from '../shared/hours.ts';
import { firstDayOf } from '../shared/periods.ts';
import { averageMonthOrYear, averageOver } from './averages.ts';
import type { PriceAverage } from './averages.ts';
import type { HourlyPricesByKind } from './hourly-prices.ts';
import { isMonthOrYear } from './month-or-year.ts';
import type { MonthOrYear } from './month-or-year.ts';
import type { PriceGranularity } from './price-granularity.schema.ts';
import type { Prices } from './prices.schema.ts';
import { countZeroAndNegativeHours } from './zero-and-negative-hours.ts';

/**
 * Prices of a point.
 */
type PricePoint = Prices['points'][number];

/**
 * Groups the hours of a period by the point they belong to.
 *
 * @param hours - Start of each hour of the period, in order.
 * @param granularity - Size of the points.
 * @returns The hours of each point, in order.
 */
export const groupByPoint = (hours: readonly string[], granularity: PriceGranularity) => [
  ...Map.groupBy(hours, (hour) =>
    granularity === 'hour' ? hour : firstDayOf(dayOf(hour), granularity),
  ).values(),
];

/**
 * Average of each price over a point.
 */
type Averages = Readonly<Record<keyof HourlyPricesByKind, PriceAverage | undefined>>;

const joinPrices = (time: string, { pvpc, spot }: Averages) => {
  const isPartial = [pvpc, spot].some((price) => price?.isWhole === false);

  return {
    time,
    pvpc: pvpc?.average,
    spot: spot?.average,
    ...(isPartial && { partial: true as const }),
  };
};

/**
 * Finds the prices of an hour or a day.
 *
 * @param hours - Start of each hour of the point, in order.
 * @param prices - Price of each hour.
 * @returns The point, partial when one of its prices is not whole, and absent when it has no price
 * at all.
 */
export const findHourOrDay = (hours: readonly string[], prices: HourlyPricesByKind) => {
  const [time] = hours;
  const pvpc = averageOver(hours, prices.pvpc);
  const spot = averageOver(hours, prices.spot);

  return time && (pvpc || spot) ? joinPrices(time, { pvpc, spot }) : undefined;
};

const findMonthOrYear = (
  hours: readonly string[],
  prices: HourlyPricesByKind,
  granularity: MonthOrYear,
): PricePoint | undefined => {
  const [time] = hours;
  const pvpc = averageMonthOrYear(hours, prices.pvpc, granularity);
  const spot = averageMonthOrYear(hours, prices.spot, granularity);
  const [lastDay] = [pvpc, spot].flatMap((price) => price?.lastDay ?? []).toSorted();

  if (!time || !lastDay) {
    return undefined;
  }

  const point = joinPrices(time, { pvpc, spot });

  return point.partial ? { ...point, lastDay } : point;
};

const findPoint = (
  hours: readonly string[],
  prices: HourlyPricesByKind,
  granularity: PriceGranularity,
): PricePoint | undefined => {
  if (granularity === 'hour') {
    return findHourOrDay(hours, prices);
  }

  const point = isMonthOrYear(granularity)
    ? findMonthOrYear(hours, prices, granularity)
    : findHourOrDay(hours, prices);

  return point && { ...point, ...countZeroAndNegativeHours(hours, prices.spot) };
};

/**
 * Finds the prices of each point of a period.
 *
 * @param hours - Start of each hour of the period, in order.
 * @param prices - Price of each hour.
 * @param granularity - Size of each point.
 * @returns The points that have some price, in order.
 */
export const findPoints = (
  hours: readonly string[],
  prices: HourlyPricesByKind,
  granularity: PriceGranularity,
) =>
  groupByPoint(hours, granularity)
    .map((hoursOfPoint) => findPoint(hoursOfPoint, prices, granularity))
    .filter((point) => point !== undefined);
