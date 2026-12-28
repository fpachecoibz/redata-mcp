import { asCall } from '../shared/call.ts';
import { dayOf, findRuns, getCurrentHour, listHours } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { getToday } from '../shared/periods.ts';
import type { HourlyPrices } from './averages.ts';
import { requestHourlyPrices, requestHourlyPricesByMonth } from './hourly-prices.ts';
import { checkPeriod } from './limits.ts';
import { isMonthOrYear } from './month-or-year.ts';
import { findHourOrDay, findPoints } from './points.ts';
import type { PriceGranularity } from './price-granularity.schema.ts';
import type { Prices } from './prices.schema.ts';
import { summarize, summarizeSpot } from './summary.ts';

/**
 * Period and granularity of the prices to get.
 */
export type PricesQuery = Readonly<{
  /**
   * Range of days the prices cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: PriceGranularity;
}>;

const findMissingHours = (
  price: Prices['missing'][number]['price'],
  prices: HourlyPrices,
  hours: readonly string[],
  today: string,
) => {
  const untilToday = findRuns(hours, (hour) => !prices.has(hour) && dayOf(hour) <= today);
  const stillToCome = findRuns(hours, (hour) => !prices.has(hour) && dayOf(hour) > today);

  return [
    ...untilToday.map(({ firstHour, lastHour }) => ({
      price,
      firstHour,
      lastHour,
      reason: 'no_data' as const,
    })),
    ...stillToCome.map(({ firstHour, lastHour }) => ({
      price,
      firstHour,
      lastHour,
      reason: 'not_published_yet' as const,
    })),
  ];
};

const noPricesError = ({ start, end }: Period, today: string) =>
  new Error(
    start > today
      ? `The prices from ${start} to ${end} are not published yet. The prices of each day are published the day before, in Madrid time: the spot price in the afternoon and the PVPC around 20:45. Today is ${today}. Use earlier dates, or try again later.`
      : `There is no price data from ${start} to ${end}. Use other dates.`,
  );

/**
 * Gets what electricity costs over a period: the regulated tariff and the spot market price.
 *
 * @param query - Period and granularity.
 * @returns The prices, in €/MWh.
 * @throws {Error} If the period is not supported, there are no prices, or REData fails.
 */
export const getPrices = asCall(async (query: PricesQuery): Promise<Prices> => {
  const { period, granularity } = query;

  checkPeriod(period, granularity);

  const today = getToday();
  const currentHour = getCurrentHour();
  const hours = listHours(period);
  const prices = isMonthOrYear(granularity)
    ? await requestHourlyPricesByMonth(period, today)
    : await requestHourlyPrices(period);
  const points = findPoints(hours, prices, granularity);

  if (points.length === 0) {
    throw noPricesError(period, today);
  }

  return {
    region: 'mainland',
    ...query,
    unit: '€/MWh',
    averageType: 'simple',
    current: findHourOrDay([currentHour], prices),
    summary: {
      pvpc: summarize(hours, prices.pvpc, granularity),
      spot: summarizeSpot(hours, prices.spot, granularity),
    },
    points,
    missing: [
      ...findMissingHours('pvpc', prices.pvpc, hours, today),
      ...findMissingHours('spot', prices.spot, hours, today),
    ],
  };
});
