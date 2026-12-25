import { dayOf } from '../shared/hours.ts';
import { sum } from '../shared/numbers.ts';

/**
 * Price of each hour that has one, by the start of the hour and in order.
 */
export type HourlyPrices = ReadonlyMap<string, number>;

/**
 * Averages several prices, each counting the same.
 *
 * @param prices - Prices to average, at least one.
 * @returns The average, without rounding it to cents.
 */
export const averageOf = (prices: readonly number[]) => sum(prices) / prices.length;

/**
 * Rounds a price to cents, once nothing else is calculated from it.
 *
 * @param price - Price to round.
 * @returns The price, with two decimals at most.
 */
export const roundToCents = (price: number) => Math.round(price * 100) / 100;

/**
 * Averages one price over several hours.
 *
 * @param hours - Start of each hour.
 * @param prices - Price of each hour.
 * @returns The average of the hours that have a price, absent when none does.
 */
export const averageOver = (hours: readonly string[], prices: HourlyPrices) => {
  const found = hours.flatMap((hour) => prices.get(hour) ?? []);

  return found.length > 0 ? roundToCents(averageOf(found)) : undefined;
};

/**
 * Average of a month or a year, from its first day to the last one with a price.
 */
type AverageToDate = Readonly<{
  /**
   * The average, rounded to cents.
   */
  average: number;

  /**
   * Last day with a price, as YYYY-MM-DD.
   */
  lastDay: string;
}>;

/**
 * Averages one price over a month or a year, as far as it reaches.
 *
 * @param hours - Start of each hour of the month or the year, in order.
 * @param prices - Price of each hour.
 * @returns The average and the last day it reaches, absent when there is no price on the first day.
 */
export const averageToDate = (
  hours: readonly string[],
  prices: HourlyPrices,
): AverageToDate | undefined => {
  const average = averageOver(hours, prices);
  const [firstDay] = hours.map(dayOf);
  const daysWithPrice = hours.filter((hour) => prices.has(hour)).map(dayOf);
  const lastDay = daysWithPrice.at(-1);
  const startsOnFirstDay = daysWithPrice[0] === firstDay;

  return average !== undefined && lastDay && startsOnFirstDay ? { average, lastDay } : undefined;
};
