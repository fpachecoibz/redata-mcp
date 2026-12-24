/**
 * Adds figures up and rounds the sum to three decimals, which removes the noise of adding decimals.
 *
 * @param values - Figures to add.
 * @returns The sum, with three decimals at most.
 */
export const sum = (values: readonly number[]) =>
  Math.round(values.reduce((total, value) => total + value, 0) * 1000) / 1000;
