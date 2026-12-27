/**
 * Adds up figures that something else will be added to, because rounding more than once can change the
 * last decimal.
 *
 * @param values - Figures to add.
 * @returns The sum, with the noise of adding decimals.
 */
export const sumWithoutRounding = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

/**
 * Adds figures up and rounds the sum to three decimals, which removes the noise of adding decimals.
 *
 * @param values - Figures to add.
 * @returns The sum, with three decimals at most.
 */
export const sum = (values: readonly number[]) =>
  Math.round(sumWithoutRounding(values) * 1000) / 1000;

/**
 * Adds figures up when none is missing, because the sum of the others is not that of all of them.
 *
 * @param values - Figures to add, with those that are missing as `undefined`.
 * @returns The sum, with three decimals at most, or nothing when a figure is missing.
 */
export const sumIfComplete = (values: ReadonlyArray<number | undefined>) => {
  const figures = values.filter((value) => value !== undefined);

  return figures.length === values.length ? sum(figures) : undefined;
};

/**
 * Adds up the figures that REData publishes, for those in which one that is missing is nothing to
 * add.
 *
 * @param values - Figures to add, with those that are missing as `undefined`.
 * @returns The sum of the others, with three decimals at most, or nothing when all are missing.
 */
export const sumPublished = (values: ReadonlyArray<number | undefined>) => {
  const figures = values.filter((value) => value !== undefined);

  return figures.length > 0 ? sum(figures) : undefined;
};

/**
 * Calculates something from a figure that REData may not publish.
 *
 * @param figure - The figure, if it is published.
 * @param calculate - Calculates the result from it.
 * @returns The result, or nothing when there is no figure.
 */
export const ifPublished = <Figure, Result>(
  figure: Figure | undefined,
  calculate: (figure: Figure) => Result,
) => (figure === undefined ? undefined : calculate(figure));

/**
 * Rounds a price to cents, once nothing else is calculated from it.
 *
 * @param price - Price to round.
 * @returns The price, with two decimals at most, and 0 instead of the -0 that `Math.round` gives.
 */
export const roundToCents = (price: number) => Math.round(price * 100) / 100 + 0;

/**
 * Calculates the share of a figure in a total.
 *
 * @param part - Figure to compare with the total.
 * @param total - Figure that is the 100%.
 * @returns The share, from 0 to 100 and with one decimal at most, or 0 when the total is 0.
 */
export const toPercentage = (part: number, total: number) =>
  total === 0 ? 0 : Math.round((part / total) * 1000) / 10;
