import { asCall } from '../shared/call.ts';
import { getCurrentHour, listHours } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { getToday } from '../shared/periods.ts';
import { requestHourlyPrices, requestHourlyPricesByMonth } from './hourly-prices.ts';
import { checkPeriod } from './limits.ts';
import { findMissingHours } from './missing.ts';
import { isMonthOrYear } from './month-or-year.ts';
import type { HourOrLonger } from './month-or-year.ts';
import { findHourOrDay, findPoints } from './points.ts';
import type { PriceGranularity } from './price-granularity.schema.ts';
import type { Prices } from './prices.schema.ts';
import { findPricesByQuarter } from './quarter-hours.ts';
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

const noPricesError = ({ start, end }: Period, today: string) =>
  new Error(
    start > today
      ? `The prices from ${start} to ${end} are not published yet. The prices of each day are published the day before, in Madrid time: the spot price in the afternoon and the PVPC around 20:45. Today is ${today}. Use earlier dates, or try again later.`
      : `There is no price data from ${start} to ${end}. Use other dates.`,
  );

const findPricesByHourOrLonger = async (
  period: Period,
  granularity: HourOrLonger,
  today: string,
) => {
  const currentHour = getCurrentHour();
  const hours = listHours(period);
  const prices = isMonthOrYear(granularity)
    ? await requestHourlyPricesByMonth(period, today)
    : await requestHourlyPrices(period);

  return {
    current: findHourOrDay([currentHour], prices),
    summary: {
      pvpc: summarize(hours, prices.pvpc, granularity),
      spot: summarizeSpot(hours, prices.spot, granularity),
    },
    points: findPoints(hours, prices, granularity),
    missing: [
      ...findMissingHours('pvpc', prices.pvpc, hours, today),
      ...findMissingHours('spot', prices.spot, hours, today),
    ],
  };
};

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
  const found =
    granularity === 'quarter_hour'
      ? await findPricesByQuarter(period, today)
      : await findPricesByHourOrLonger(period, granularity, today);

  if (found.points.length === 0) {
    throw noPricesError(period, today);
  }

  return { region: 'mainland', ...query, unit: '€/MWh', averageType: 'simple', ...found };
});
