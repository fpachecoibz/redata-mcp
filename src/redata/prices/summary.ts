import { dayOf } from '../shared/hours.ts';
import { roundToCents } from '../shared/numbers.ts';
import { lastDayOf } from '../shared/periods.ts';
import { averageOf, averageOver, averageToDate } from './averages.ts';
import type { HourlyPrices } from './averages.ts';
import { isMonthOrYear } from './month-or-year.ts';
import { groupByPoint } from './points.ts';
import type { PriceGranularity } from './price-granularity.schema.ts';
import type { Prices } from './prices.schema.ts';

/**
 * Average and extremes of one price over a period.
 */
type PriceSummary = NonNullable<Prices['summary']['pvpc']>;

/**
 * Price of an hour, a day or a month, rounded to cents.
 */
type TimedPrice = PriceSummary['min'];

const findExtremes = (prices: readonly TimedPrice[]) => {
  const [first] = prices;

  if (!first) {
    return undefined;
  }

  return {
    min: prices.reduce((min, price) => (price.price < min.price ? price : min), first),
    max: prices.reduce((max, price) => (price.price > max.price ? price : max), first),
  };
};

const averageDays = (hours: readonly string[], prices: HourlyPrices): readonly TimedPrice[] =>
  groupByPoint(hours, 'day').flatMap((hoursOfDay) => {
    const [time] = hoursOfDay;
    const price = averageOver(hoursOfDay, prices);

    return time && price !== undefined ? [{ time, price }] : [];
  });

const averageWholeMonths = (
  hours: readonly string[],
  prices: HourlyPrices,
): readonly TimedPrice[] =>
  groupByPoint(hours, 'month').flatMap((hoursOfMonth) => {
    const [time] = hoursOfMonth;
    const month = averageToDate(hoursOfMonth, prices);

    return time && month?.lastDay === lastDayOf(dayOf(time), 'month')
      ? [{ time, price: month.average }]
      : [];
  });

const summarizeDaysAndMonths = (hours: readonly string[], prices: HourlyPrices) => {
  const days = findExtremes(averageDays(hours, prices));
  const months = findExtremes(averageWholeMonths(hours, prices));
  const isPartial = hours.some((hour) => !prices.has(hour));

  return {
    ...(isPartial && { partial: true as const }),
    ...(days && { minDay: days.min, maxDay: days.max }),
    ...(months && { minMonth: months.min, maxMonth: months.max }),
  };
};

/**
 * Summarizes one price over a period.
 *
 * @param hours - Start of each hour of the period, in order.
 * @param prices - Price of each hour.
 * @param granularity - Size of each point: by month and by year, the summary has days and months too.
 * @returns The average and the extremes, absent when no hour has a price.
 */
export const summarize = (
  hours: readonly string[],
  prices: HourlyPrices,
  granularity: PriceGranularity,
): PriceSummary | undefined => {
  const extremeHours = findExtremes(
    Array.from(prices, ([time, price]) => ({ time, price: roundToCents(price) })),
  );

  if (!extremeHours) {
    return undefined;
  }

  return {
    average: roundToCents(averageOf([...prices.values()])),
    ...extremeHours,
    ...(isMonthOrYear(granularity) && summarizeDaysAndMonths(hours, prices)),
  };
};
