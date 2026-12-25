import { hourOf } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, splitByPoint } from '../shared/periods.ts';
import { requestIndicators, startDeadline } from '../shared/request.ts';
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
 * Requests the price of each hour of a period of one month at most, with one request.
 *
 * @param period - Range of days.
 * @param deadline - Deadline shared with other requests, one of its own by default.
 * @returns The hours that have a price, in €/MWh.
 * @throws {Error} If REData fails.
 */
export const requestHourlyPrices = async (
  period: Period,
  deadline?: AbortSignal,
): Promise<HourlyPricesByKind> => {
  const indicators = await requestIndicators(
    'mercados/precios-mercados-tiempo-real',
    { period, granularity: 'hour' },
    deadline,
  );

  const pricesOf = (indicatorId: string): HourlyPrices => {
    const points = indicators.find(({ id }) => id === indicatorId)?.points ?? [];
    const pointsByHour = Map.groupBy(points, ({ time }) => hourOf(time));

    return new Map(
      [...pointsByHour].map(([hour, quarters]) => [
        hour,
        averageOf(quarters.map(({ value }) => value)),
      ]),
    );
  };

  return { pvpc: pricesOf('1001'), spot: pricesOf('600') };
};

const joinMonths = (months: readonly HourlyPrices[]): HourlyPrices =>
  new Map(months.flatMap((prices) => Array.from(prices)));

const maxRequestsAtOnce = 12;

const requestInGroups = async (
  months: readonly Period[],
  deadline: AbortSignal,
): Promise<readonly HourlyPricesByKind[]> => {
  const group = months.slice(0, maxRequestsAtOnce);
  const rest = months.slice(maxRequestsAtOnce);
  const prices = await Promise.all(
    group.map(async (month) => requestHourlyPrices(month, deadline)),
  );

  return rest.length > 0 ? [...prices, ...(await requestInGroups(rest, deadline))] : prices;
};

/**
 * Requests the price of each hour of a period with one request per month, except for the months that
 * start after tomorrow, which have no prices yet. All the requests share one deadline.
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
  const pricesByMonth = await requestInGroups(months, startDeadline());

  return {
    pvpc: joinMonths(pricesByMonth.map(({ pvpc }) => pvpc)),
    spot: joinMonths(pricesByMonth.map(({ spot }) => spot)),
  };
};
