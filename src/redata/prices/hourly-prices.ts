import { dayOf, hourOf } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, splitByPoint } from '../shared/periods.ts';
import { requestIndicators } from '../shared/request.ts';
import { averageOf } from './averages.ts';
import type { HourlyPrices } from './averages.ts';

/**
 * Hourly prices of each kind.
 */
export type HourlyPricesByKind = Readonly<{
  /**
   * The regulated tariff.
   */
  pvpc: HourlyPrices;

  /**
   * The spot market price.
   */
  spot: HourlyPrices;
}>;

const firstDayOfSpotByQuarter = '2025-01-01';

/**
 * Requests the price of each hour of a period of one month at most, with one request.
 *
 * @param period - Range of days.
 * @returns The hours that have a price, in €/MWh.
 * @throws {Error} If REData fails.
 */
export const requestHourlyPrices = async (period: Period): Promise<HourlyPricesByKind> => {
  const indicators = await requestIndicators('mercados/precios-mercados-tiempo-real', {
    period,
    granularity: 'hour',
  });

  const pricesOf = (
    indicatorId: string,
    countPricesWithin: (hour: string) => number,
  ): HourlyPrices => {
    const points = indicators.find(({ id }) => id === indicatorId)?.points ?? [];
    const pointsByHour = Map.groupBy(points, ({ time }) => hourOf(time));

    return new Map(
      [...pointsByHour].map(([hour, found]) => [
        hour,
        {
          price: averageOf(found.map(({ value }) => value)),
          isWhole: found.length >= countPricesWithin(hour),
        },
      ]),
    );
  };

  return {
    pvpc: pricesOf('1001', () => 1),
    spot: pricesOf('600', (hour) => (dayOf(hour) < firstDayOfSpotByQuarter ? 1 : 4)),
  };
};

const joinMonths = (months: readonly HourlyPrices[]): HourlyPrices =>
  new Map(months.flatMap((prices) => Array.from(prices)));

/**
 * Requests the price of each hour of a period with one request per month, except for the months that
 * start after tomorrow, which have no prices yet.
 *
 * @param period - Range of days.
 * @param today - Current day.
 * @returns The hours that have a price, in €/MWh.
 * @throws {Error} If REData fails in any of the months, or takes too long to answer them all.
 */
export const requestHourlyPricesByMonth = async (
  period: Period,
  today: string,
): Promise<HourlyPricesByKind> => {
  const tomorrow = addDays(today, 1);
  const months = splitByPoint(period, 'month').filter(({ start }) => start <= tomorrow);
  const pricesByMonth = await Promise.all(months.map(async (month) => requestHourlyPrices(month)));

  return {
    pvpc: joinMonths(pricesByMonth.map(({ pvpc }) => pvpc)),
    spot: joinMonths(pricesByMonth.map(({ spot }) => spot)),
  };
};
