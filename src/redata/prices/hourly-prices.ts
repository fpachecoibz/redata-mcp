import { dayOf, hourOf } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, splitByPoint } from '../shared/periods.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Indicator } from '../shared/request.ts';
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

/**
 * First day with a spot price for each quarter of an hour, as YYYY-MM-DD.
 */
export const firstDayOfSpotByQuarter = '2025-01-01';

const requestPublishedPrices = async (period: Period) => {
  const indicators = await requestIndicators('mercados/precios-mercados-tiempo-real', {
    period,
    granularity: 'hour',
  });

  const pointsOf = (indicatorId: string) =>
    indicators.find(({ id }) => id === indicatorId)?.points ?? [];

  return { pvpc: pointsOf('1001'), spot: pointsOf('600') };
};

const averageByHour = (
  points: Indicator['points'],
  countPricesWithin: (hour: string) => number,
): HourlyPrices => {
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

const averageSpotByHour = (spot: Indicator['points']) =>
  averageByHour(spot, (hour) => (dayOf(hour) < firstDayOfSpotByQuarter ? 1 : 4));

/**
 * Requests the price of each hour of a period of one month at most, with one request.
 *
 * @param period - Range of days.
 * @returns The hours that have a price, in €/MWh.
 * @throws {Error} If REData fails.
 */
export const requestHourlyPrices = async (period: Period): Promise<HourlyPricesByKind> => {
  const { pvpc, spot } = await requestPublishedPrices(period);

  return { pvpc: averageByHour(pvpc, () => 1), spot: averageSpotByHour(spot) };
};

/**
 * Spot price of each quarter of an hour, and of the hours they make up.
 */
type SpotByQuarter = Readonly<{
  /**
   * Price of each quarter that has one, by the start of the quarter and in order.
   */
  quarters: ReadonlyMap<string, number>;

  /**
   * Average of the quarters of each hour.
   */
  hours: HourlyPrices;
}>;

/**
 * Requests the spot price of each quarter of an hour of a period of one month at most, with one
 * request.
 *
 * @param period - Range of days.
 * @returns The quarters that have a price, and their hours, in €/MWh.
 * @throws {Error} If REData fails.
 */
export const requestSpotByQuarter = async (period: Period): Promise<SpotByQuarter> => {
  const { spot } = await requestPublishedPrices(period);

  return {
    quarters: new Map(spot.map(({ time, value }) => [time, value])),
    hours: averageSpotByHour(spot),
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
