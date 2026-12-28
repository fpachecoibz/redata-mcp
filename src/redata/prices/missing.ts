import { dayOf, findRuns } from '../shared/hours.ts';
import type { HourlyPrices } from './averages.ts';
import type { Prices } from './prices.schema.ts';

/**
 * Runs of a period with no price.
 */
type Missing = Prices['missing'];

const findRunsWithNoPrice = (
  times: readonly string[],
  prices: ReadonlyMap<string, unknown>,
  today: string,
) => {
  const untilToday = findRuns(times, (time) => !prices.has(time) && dayOf(time) <= today);
  const stillToCome = findRuns(times, (time) => !prices.has(time) && dayOf(time) > today);

  return [
    ...untilToday.map(({ firstHour, lastHour }) => ({
      first: firstHour,
      last: lastHour,
      reason: 'no_data' as const,
    })),
    ...stillToCome.map(({ firstHour, lastHour }) => ({
      first: firstHour,
      last: lastHour,
      reason: 'not_published_yet' as const,
    })),
  ];
};

/**
 * Finds the hours of a period with no price.
 *
 * @param price - Price to look for.
 * @param prices - Price of each hour.
 * @param hours - Start of each hour of the period, in order.
 * @param today - Current day.
 * @returns The runs of hours without it, with those still to come apart.
 */
export const findMissingHours = (
  price: Missing[number]['price'],
  prices: HourlyPrices,
  hours: readonly string[],
  today: string,
): Missing =>
  findRunsWithNoPrice(hours, prices, today).map(({ first, last, reason }) => ({
    price,
    firstHour: first,
    lastHour: last,
    reason,
  }));

/**
 * Finds the quarters of an hour of a period with no spot price.
 *
 * @param spot - Spot price of each quarter.
 * @param quarters - Start of each quarter of the period, in order.
 * @param today - Current day.
 * @returns The runs of quarters without it, with those still to come apart.
 */
export const findMissingQuarters = (
  spot: ReadonlyMap<string, number>,
  quarters: readonly string[],
  today: string,
): Missing =>
  findRunsWithNoPrice(quarters, spot, today).map(({ first, last, reason }) => ({
    price: 'spot',
    firstQuarter: first,
    lastQuarter: last,
    reason,
  }));
