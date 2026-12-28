import { sumPublished } from '../shared/numbers.ts';
import type { Flow } from './flows.ts';

/**
 * Adds up the electricity exchanged in each direction, and the published balances.
 *
 * @param flows - Figures to add up.
 * @returns The sums, each absent when it has no figure.
 */
export const addUp = (flows: readonly Flow[]) => {
  const sumOf = (direction: Flow['direction']) =>
    sumPublished(flows.filter((flow) => flow.direction === direction).map(({ value }) => value));

  return {
    imports: sumOf('imports'),
    exports: sumOf('exports'),
    netImports: sumOf('netImports'),
  };
};

/**
 * Adds up the electricity exchanged with each country.
 *
 * @param flows - Figures to add up.
 * @returns The sums of each country that has some figure.
 */
export const addUpByCountry = (flows: readonly Flow[]) =>
  Object.fromEntries(
    [...Map.groupBy(flows, ({ country }) => country)].map(([country, flowsOfCountry]) => [
      country,
      addUp(flowsOfCountry),
    ]),
  );
