import { asCall } from '../shared/call.ts';
import { dayOf, listHours } from '../shared/hours.ts';
import { checkPeriod } from '../shared/limits.ts';
import { findMissing, firstDayOf, getToday, lastDayOf, overlapsPoint } from '../shared/periods.ts';
import { findLastFinishedDay } from '../shared/publication.ts';
import { breakDown } from './averages.ts';
import { requestMonthlyPrices } from './monthly-prices.ts';
import type { MonthlyPrices, PriceBreakdownQuery } from './monthly-prices.ts';
import type { PriceBreakdownGranularity } from './price-breakdown-granularity.schema.ts';
import type { PriceBreakdown } from './price-breakdown.schema.ts';
import { noBreakdownError } from './publication.ts';

const requestFinishedMonths = async (
  { period, granularity }: PriceBreakdownQuery,
  today: string,
) => {
  const { start, end } = period;
  const lastFinishedDay = findLastFinishedDay(today);

  if (start > lastFinishedDay) {
    return [];
  }

  return requestMonthlyPrices({
    period: { start, end: end < lastFinishedDay ? end : lastFinishedDay },
    granularity,
  });
};

const describePoints = (
  months: readonly MonthlyPrices[],
  granularity: PriceBreakdownGranularity,
  missing: PriceBreakdown['missing'],
): PriceBreakdown['points'] => {
  const describePoint = (time: string, monthsOfPoint: readonly MonthlyPrices[]) => {
    const day = dayOf(time);
    const lastMonth = monthsOfPoint.at(-1);
    const isPartial = missing.some((period) => overlapsPoint(period, day, granularity));

    return {
      time,
      ...breakDown(monthsOfPoint),
      ...(isPartial &&
        lastMonth && { partial: true as const, lastDay: lastDayOf(lastMonth.day, 'month') }),
    };
  };

  const monthsByPoint = Map.groupBy(months, ({ day }) => firstDayOf(day, granularity));

  return [...monthsByPoint].flatMap(([day, monthsOfPoint]) =>
    listHours({ start: day, end: day })
      .slice(0, 1)
      .map((firstHour) => describePoint(firstHour, monthsOfPoint)),
  );
};

/**
 * Gets what the final price of electricity is made of over a period.
 *
 * @param query - Period and granularity.
 * @returns The final price and its parts, in €/MWh.
 * @throws {Error} If the period is not supported, nothing is published yet, or REData fails.
 */
export const getPriceBreakdown = asCall(
  async (query: PriceBreakdownQuery): Promise<PriceBreakdown> => {
    const { period, granularity } = query;
    const today = getToday();

    checkPeriod(period, granularity, today, {
      name: 'The price breakdown',
      firstDay: '2014-01-01',
      isDaily: false,
    });

    const months = await requestFinishedMonths(query, today);

    if (months.length === 0) {
      throw noBreakdownError(query, today);
    }

    const missing = findMissing(period, 'month', months);

    return {
      region: 'mainland',
      ...query,
      unit: '€/MWh',
      energyUnit: 'MWh',
      costUnit: '€',
      averageType: 'weighted',
      summary: { ...breakDown(months), ...(missing.length > 0 && { partial: true }) },
      points: describePoints(months, granularity, missing),
      missing,
    };
  },
);
