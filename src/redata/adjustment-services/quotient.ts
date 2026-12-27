import { sum } from '../shared/numbers.ts';

const isSameSize = (one: number, other: number) => sum([Math.abs(one)]) === sum([Math.abs(other)]);

/**
 * Reads the price of an indicator that REData calculates as an amount divided by an energy, such as
 * `718/680`. When some month of the request lacks one of the two, REData does not divide them in
 * every point: it gives both, the amount first, or the only one there is.
 *
 * @param values - Values of the indicator in a point, in the order of the answer.
 * @param energy - Energy of the point, in MWh and with any sign.
 * @returns The price, in €/MWh, or nothing when the values do not hold one.
 */
export const readQuotient = (values: readonly number[], energy: number | undefined) => {
  const [quotientOrAmount, energyOfAmount] = values;

  if (quotientOrAmount === undefined || !energy) {
    return undefined;
  }

  if (energyOfAmount !== undefined) {
    return energyOfAmount === 0 ? undefined : quotientOrAmount / energyOfAmount;
  }

  return isSameSize(quotientOrAmount, energy) ? undefined : quotientOrAmount;
};
