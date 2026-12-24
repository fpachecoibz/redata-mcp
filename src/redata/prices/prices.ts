import { sum } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { getToday } from '../shared/periods.ts';
import { requestIndicators } from '../shared/request.ts';
import { dayOf, getCurrentHour, hourOf, listHours } from './hours.ts';
import { checkPeriod } from './limits.ts';
import type { PriceGranularity } from './price-granularity.schema.ts';
import type { Prices } from './prices.schema.ts';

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

/**
 * Price of each hour that has one, by the start of the hour.
 */
type HourlyPrices = ReadonlyMap<string, number>;

/**
 * Hourly prices of each kind.
 */
type HourlyPricesByKind = Readonly<{
  /**
   * The regulated tariff.
   */
  pvpc: HourlyPrices;

  /**
   * The spot market price.
   */
  spot: HourlyPrices;
}>;

const averageOf = (prices: readonly number[]) => sum(prices) / prices.length;

const roundToCents = (price: number) => Math.round(price * 100) / 100;

const requestHourlyPrices = async (period: Period): Promise<HourlyPricesByKind> => {
  const indicators = await requestIndicators('mercados/precios-mercados-tiempo-real', {
    period,
    granularity: 'hour',
  });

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

const averageOver = (hours: readonly string[], prices: HourlyPrices) => {
  const found = hours.flatMap((hour) => prices.get(hour) ?? []);

  return found.length > 0 ? roundToCents(averageOf(found)) : undefined;
};

const findPoint = (hours: readonly string[], prices: HourlyPricesByKind) => {
  const [time] = hours;
  const pvpc = averageOver(hours, prices.pvpc);
  const spot = averageOver(hours, prices.spot);
  const hasPrice = pvpc !== undefined || spot !== undefined;

  return time && hasPrice ? { time, pvpc, spot } : undefined;
};

const summarize = (prices: HourlyPrices) => {
  const hours = [...prices].map(([time, price]) => ({ time, price: roundToCents(price) }));
  const [firstHour] = hours;

  if (!firstHour) {
    return undefined;
  }

  return {
    average: roundToCents(averageOf([...prices.values()])),
    min: hours.reduce((min, hour) => (hour.price < min.price ? hour : min), firstHour),
    max: hours.reduce((max, hour) => (hour.price > max.price ? hour : max), firstHour),
  };
};

/**
 * Run of hours in a row without one of the prices.
 */
type MissingHours = Prices['missing'][number];

const findMissingHours = (
  price: MissingHours['price'],
  prices: HourlyPrices,
  hours: readonly string[],
  today: string,
) => {
  const missing: MissingHours[] = [];
  let run: MissingHours | undefined;

  for (const hour of hours) {
    const reason = dayOf(hour) > today ? 'not_published_yet' : 'no_data';

    if (prices.has(hour)) {
      run = undefined;
    } else if (run?.reason === reason) {
      run.lastHour = hour;
    } else {
      run = { price, firstHour: hour, lastHour: hour, reason };
      missing.push(run);
    }
  }

  return missing;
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
export const getPrices = async (query: PricesQuery): Promise<Prices> => {
  const { period, granularity } = query;

  checkPeriod(period, granularity);

  const today = getToday();
  const currentHour = getCurrentHour();
  const hours = listHours(period);
  const prices = await requestHourlyPrices(period);
  const hoursByPoint = Map.groupBy(hours, granularity === 'day' ? dayOf : hourOf);
  const points = [...hoursByPoint.values()]
    .map((hoursOfPoint) => findPoint(hoursOfPoint, prices))
    .filter((point) => point !== undefined);

  if (points.length === 0) {
    throw noPricesError(period, today);
  }

  return {
    region: 'mainland',
    ...query,
    unit: '€/MWh',
    averageType: 'simple',
    current: findPoint([currentHour], prices),
    summary: { pvpc: summarize(prices.pvpc), spot: summarize(prices.spot) },
    points,
    missing: [
      ...findMissingHours('pvpc', prices.pvpc, hours, today),
      ...findMissingHours('spot', prices.spot, hours, today),
    ],
  };
};
