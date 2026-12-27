import { dayOf } from '../shared/hours.ts';
import { roundToCents, sum } from '../shared/numbers.ts';
import { lastDayOf } from '../shared/periods.ts';
import type { MonthOrYear } from './month-or-year.ts';

/**
 * Price of an hour.
 */
type HourPrice = Readonly<{
  /**
   * The price, or the average of those published within the hour, without rounding it to cents.
   */
  price: number;

  /**
   * Whether every price published within the hour is there.
   */
  isWhole: boolean;
}>;

/**
 * Price of each hour that has one, by the start of the hour and in order.
 */
export type HourlyPrices = ReadonlyMap<string, HourPrice>;

/**
 * Averages several prices, each counting the same.
 *
 * @param prices - Prices to average, at least one.
 * @returns The average, without rounding it to cents.
 */
export const averageOf = (prices: readonly number[]) => sum(prices) / prices.length;

/**
 * Average of the hours that have a price.
 */
export type PriceAverage = Readonly<{
  /**
   * The average, rounded to cents.
   */
  average: number;

  /**
   * Whether every hour has a price, and all of them are whole.
   */
  isWhole: boolean;
}>;

/**
 * Averages one price over several hours.
 *
 * @param hours - Start of each hour.
 * @param prices - Price of each hour.
 * @returns The average and whether it is whole, absent when no hour has a price.
 */
export const averageOver = (
  hours: readonly string[],
  prices: HourlyPrices,
): PriceAverage | undefined => {
  const found = hours.flatMap((hour) => prices.get(hour) ?? []);

  if (found.length === 0) {
    return undefined;
  }

  return {
    average: roundToCents(averageOf(found.map(({ price }) => price))),
    isWhole: found.length === hours.length && found.every(({ isWhole }) => isWhole),
  };
};

/**
 * Average of the hours of a month or a year that have a price.
 */
type MonthOrYearAverage = PriceAverage &
  Readonly<{
    /**
     * Last day with a price, as YYYY-MM-DD.
     */
    lastDay: string;
  }>;

/**
 * Averages one price over a month or a year.
 *
 * @param hours - Start of each hour of the period in the month or the year, in order and from its
 * first one.
 * @param prices - Price of each hour.
 * @param granularity - Whether it is a month or a year.
 * @returns The average and what it covers, absent when no hour has a price.
 */
export const averageMonthOrYear = (
  hours: readonly string[],
  prices: HourlyPrices,
  granularity: MonthOrYear,
): MonthOrYearAverage | undefined => {
  const found = averageOver(hours, prices);
  const lastHour = hours.findLast((hour) => prices.has(hour));

  if (!found || !lastHour) {
    return undefined;
  }

  const lastDay = dayOf(lastHour);
  const reachesTheEnd = lastDay === lastDayOf(lastDay, granularity);

  return { average: found.average, lastDay, isWhole: found.isWhole && reachesTheEnd };
};
