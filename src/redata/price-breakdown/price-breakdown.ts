import { asCall } from '../shared/call.ts';
import { checkPeriod } from '../shared/limits.ts';
import { roundToCents, toPercentage } from '../shared/numbers.ts';
import { findMissing, getToday } from '../shared/periods.ts';
import { findLastFinishedDay } from '../shared/publication.ts';
import { averageByEnergy } from './averages.ts';
import type { PriceBreakdown } from './price-breakdown.schema.ts';
import { noBreakdownError } from './publication.ts';
import { mapComponents, requestPrices } from './published-prices.ts';
import type { PriceBreakdownQuery, PriceFigures, PricePoint } from './published-prices.ts';

const requestPricesOfFinishedMonths = async (
  { period, granularity }: PriceBreakdownQuery,
  today: string,
) => {
  const { start, end } = period;
  const lastFinishedDay = findLastFinishedDay(today);

  if (start > lastFinishedDay) {
    return [];
  }

  return requestPrices(
    { period: { start, end: end < lastFinishedDay ? end : lastFinishedDay }, granularity },
    today,
  );
};

const ifPublished = (figure: number | undefined, calculate: (figure: number) => number) =>
  figure === undefined ? undefined : calculate(figure);

const describeFigures = (figures: PriceFigures) => {
  const { components, adjustmentsPrice, adjustmentsCost, energy } = figures;
  const finalPrice = roundToCents(figures.finalPrice);
  const price = ifPublished(adjustmentsPrice, roundToCents);

  return {
    finalPrice,
    components: mapComponents((component) => ifPublished(components[component], roundToCents)),
    adjustmentServices: {
      price,
      percentage: ifPublished(price, (published) => toPercentage(published, finalPrice)),
      cost: ifPublished(adjustmentsCost, Math.round),
    },
    energy,
  };
};

const describePoint = (point: PricePoint) => ({
  time: point.time,
  ...describeFigures(point),
  ...(point.isPartial && { partial: true as const }),
});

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

    const points = await requestPricesOfFinishedMonths(query, today);

    if (points.length === 0) {
      throw noBreakdownError(query, today);
    }

    const average = averageByEnergy(points);

    const missing = findMissing(
      period,
      'month',
      points.flatMap(({ months }) => months),
    );

    const isPartial = missing.length > 0 || points.some((point) => point.isPartial);

    return {
      region: 'mainland',
      ...query,
      unit: '€/MWh',
      energyUnit: 'MWh',
      costUnit: '€',
      averageType: 'weighted',
      summary: average && {
        ...describeFigures(average),
        ...(isPartial && { partial: true }),
      },
      points: points.map((point) => describePoint(point)),
      missing,
    };
  },
);
