import { averageMonthOrYear, averageOver } from './averages.ts';
import type { HourlyPrices } from './averages.ts';
import { isMonthOrYear } from './month-or-year.ts';
import { groupByPoint } from './points.ts';
import type { PriceGranularity } from './price-granularity.schema.ts';
import type { Prices } from './prices.schema.ts';
import { countZeroAndNegativeHours } from './zero-and-negative-hours.ts';

/**
 * Average and extremes of one price over a period.
 */
type PriceSummary = NonNullable<Prices['summary']['pvpc']>;

/**
 * Price of a quarter as published, or of an hour, a day or a month, rounded to cents.
 */
type TimedPrice = NonNullable<PriceSummary['min']>;

/**
 * Finds the cheapest and the most expensive of several prices.
 *
 * @param prices - Prices to compare, in order.
 * @returns The first of each in a tie, absent when there are no prices.
 */
export const findExtremes = (prices: readonly TimedPrice[]) => {
  const [first] = prices;

  if (!first) {
    return undefined;
  }

  return {
    min: prices.reduce((min, price) => (price.price < min.price ? price : min), first),
    max: prices.reduce((max, price) => (price.price > max.price ? price : max), first),
  };
};

const findWhole = (
  hours: readonly string[],
  prices: HourlyPrices,
  granularity: 'hour' | 'day' | 'month',
): readonly TimedPrice[] =>
  groupByPoint(hours, granularity).flatMap((hoursOfPoint) => {
    const [time] = hoursOfPoint;
    const found =
      granularity === 'month'
        ? averageMonthOrYear(hoursOfPoint, prices, granularity)
        : averageOver(hoursOfPoint, prices);

    return time && found?.isWhole ? [{ time, price: found.average }] : [];
  });

const findExtremeDaysAndMonths = (hours: readonly string[], prices: HourlyPrices) => {
  const days = findExtremes(findWhole(hours, prices, 'day'));
  const months = findExtremes(findWhole(hours, prices, 'month'));

  return {
    ...(days && { minDay: days.min, maxDay: days.max }),
    ...(months && { minMonth: months.min, maxMonth: months.max }),
  };
};

/**
 * Summarizes one price over a period.
 *
 * @param hours - Start of each hour of the period, in order.
 * @param prices - Price of each hour.
 * @param granularity - Size of each point: by month and by year, the summary has days and months too.
 * @returns The average, partial when it does not cover the whole period, and the extremes among what
 * is whole. Absent when no hour has a price.
 */
export const summarize = (
  hours: readonly string[],
  prices: HourlyPrices,
  granularity: PriceGranularity,
): PriceSummary | undefined => {
  const found = averageOver(hours, prices);

  if (!found) {
    return undefined;
  }

  return {
    average: found.average,
    ...(!found.isWhole && { partial: true as const }),
    ...findExtremes(findWhole(hours, prices, 'hour')),
    ...(isMonthOrYear(granularity) && findExtremeDaysAndMonths(hours, prices)),
  };
};

/**
 * Summarizes the spot price over a period.
 *
 * @param hours - Start of each hour of the period, in order.
 * @param prices - Spot price of each hour.
 * @param granularity - Size of each point.
 * @returns The summary of any price, and the hours at zero or below. Absent when no hour has a price.
 */
export const summarizeSpot = (
  hours: readonly string[],
  prices: HourlyPrices,
  granularity: PriceGranularity,
): Prices['summary']['spot'] => {
  const summary = summarize(hours, prices, granularity);

  return summary && { ...summary, ...countZeroAndNegativeHours(hours, prices) };
};
