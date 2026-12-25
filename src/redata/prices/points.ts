import { dayOf } from '../shared/hours.ts';
import { firstDayOf, lastDayOf } from '../shared/periods.ts';
import { averageOver, averageToDate } from './averages.ts';
import type { HourlyPricesByKind } from './hourly-prices.ts';
import { isMonthOrYear } from './month-or-year.ts';
import type { MonthOrYear } from './month-or-year.ts';
import type { PriceGranularity } from './price-granularity.schema.ts';
import type { Prices } from './prices.schema.ts';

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
 * Finds the prices of an hour or a day.
 *
 * @param hours - Start of each hour of the point, in order.
 * @param prices - Price of each hour.
 * @returns The point, absent when it has no price at all.
 */
export const findHourOrDay = (
  hours: readonly string[],
  prices: HourlyPricesByKind,
): PricePoint | undefined => {
  const [time] = hours;
  const pvpc = averageOver(hours, prices.pvpc);
  const spot = averageOver(hours, prices.spot);
  const hasPrice = pvpc !== undefined || spot !== undefined;

  return time && hasPrice ? { time, pvpc, spot } : undefined;
};

const findMonthOrYear = (
  hours: readonly string[],
  prices: HourlyPricesByKind,
  granularity: MonthOrYear,
): PricePoint | undefined => {
  const [time] = hours;
  const pvpc = averageToDate(hours, prices.pvpc);
  const spot = averageToDate(hours, prices.spot);
  const [lastDay] = [pvpc, spot].flatMap((price) => price?.lastDay ?? []).toSorted();

  if (!time || !lastDay) {
    return undefined;
  }

  const averages = { time, pvpc: pvpc?.average, spot: spot?.average };

  return lastDay < lastDayOf(dayOf(time), granularity)
    ? { ...averages, partial: true, lastDay }
    : averages;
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
    .map((hoursOfPoint) =>
      isMonthOrYear(granularity)
        ? findMonthOrYear(hoursOfPoint, prices, granularity)
        : findHourOrDay(hoursOfPoint, prices),
    )
    .filter((point) => point !== undefined);
