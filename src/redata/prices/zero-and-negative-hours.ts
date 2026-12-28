import { averageOver } from './averages.ts';
import type { HourlyPrices } from './averages.ts';

/**
 * Counts the hours in which the spot price is negative, and those in which it is zero, among those
 * that are whole. Each one goes by its price rounded to cents, the one it has in a point by hour.
 *
 * @param hours - Start of each hour to look at.
 * @param spot - Spot price of each hour.
 * @returns Both counts, absent when no hour is whole.
 */
export const countZeroAndNegativeHours = (hours: readonly string[], spot: HourlyPrices) => {
  const prices = hours.flatMap((hour) => {
    const price = averageOver([hour], spot);

    return price?.isWhole ? [price.average] : [];
  });

  if (prices.length === 0) {
    return undefined;
  }

  return {
    hoursWithNegativeSpot: prices.filter((price) => price < 0).length,
    hoursWithZeroSpot: prices.filter((price) => price === 0).length,
  };
};
