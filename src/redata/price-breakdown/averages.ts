import { sumIfComplete, sumWithoutRounding } from '../shared/numbers.ts';
import { mapComponents } from './published-prices.ts';
import type { PriceFigures } from './published-prices.ts';

/**
 * Averages the prices of several points, weighted by the energy of each one, and adds up their
 * energy and their cost.
 *
 * @param points - Figures of each point.
 * @returns The figures of all of them together, which for a single point are its own, or nothing when
 * a point has no energy to weight it by.
 */
export const averageByEnergy = (points: readonly PriceFigures[]): PriceFigures | undefined => {
  const [first, ...others] = points;

  if (others.length === 0) {
    return first;
  }

  const energy = sumIfComplete(points.map((point) => point.energy));

  if (energy === undefined) {
    return undefined;
  }

  const averageOf = (findPrice: (point: PriceFigures) => number | undefined) =>
    sumWithoutRounding(points.map((point) => (findPrice(point) ?? 0) * (point.energy ?? 0))) /
    energy;

  const averageIfPublished = (findPrice: (point: PriceFigures) => number | undefined) =>
    points.some((point) => findPrice(point) !== undefined) ? averageOf(findPrice) : undefined;

  return {
    finalPrice: averageOf(({ finalPrice }) => finalPrice),
    components: mapComponents((component) =>
      averageIfPublished(({ components }) => components[component]),
    ),
    adjustmentsPrice: averageIfPublished(({ adjustmentsPrice }) => adjustmentsPrice),
    adjustmentsCost: sumIfComplete(points.map(({ adjustmentsCost }) => adjustmentsCost)),
    energy,
  };
};
