import { roundToCents, sum, sumWithoutRounding, toPercentage } from '../shared/numbers.ts';
import type { MonthlyPrices } from './monthly-prices.ts';

const addUpAdjustments = ({
  technicalConstraints,
  secondaryReserve,
  otherAdjustments,
}: Pick<
  MonthlyPrices['components'],
  'technicalConstraints' | 'secondaryReserve' | 'otherAdjustments'
>) => sumWithoutRounding([technicalConstraints, secondaryReserve, otherAdjustments]);

/**
 * Breaks down the final price of several months together, weighted by the energy of each one.
 *
 * @param months - Prices of each month, at least one.
 * @returns The final price, its parts, which add up to it once rounded, and the energy.
 */
export const breakDown = (months: readonly MonthlyPrices[]) => {
  const energy = sum(months.map((month) => month.energy));

  const costOf = (priceOf: (month: MonthlyPrices) => number) =>
    sumWithoutRounding(months.map((month) => priceOf(month) * month.energy));

  const averageOf = (priceOf: (month: MonthlyPrices) => number) =>
    roundToCents(costOf(priceOf) / energy);

  const finalPrice = averageOf((month) => month.finalPrice);
  const gasCap = averageOf(({ components }) => components.gasCap);

  const published = {
    dayAhead: averageOf(({ components }) => components.dayAhead),
    intraday: averageOf(({ components }) => components.intraday),
    technicalConstraints: averageOf(({ components }) => components.technicalConstraints),
    secondaryReserve: averageOf(({ components }) => components.secondaryReserve),
    otherAdjustments: averageOf(({ components }) => components.otherAdjustments),
    capacityPayments: averageOf(({ components }) => components.capacityPayments),
    ...(gasCap !== 0 && { gasCap }),
  };

  const adjustments = roundToCents(addUpAdjustments(published));

  return {
    finalPrice,
    components: {
      ...published,
      difference: roundToCents(finalPrice - sumWithoutRounding(Object.values(published))),
    },
    adjustmentServices: {
      price: adjustments,
      percentage: toPercentage(adjustments, finalPrice),
      cost: Math.round(costOf(({ components }) => addUpAdjustments(components))),
    },
    energy,
  };
};
