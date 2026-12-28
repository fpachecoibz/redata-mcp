import { sum } from '../shared/numbers.ts';
import type { Indicator } from '../shared/request.ts';

/**
 * Figure of a moment, an hour or a day.
 */
export type Figure = Indicator['points'][number];

/**
 * Finds the highest of several figures.
 *
 * @param figures - Figures to compare, in any order.
 * @returns The highest one, or the first in time if several tie, absent when there are none.
 */
export const findHighest = (figures: readonly Figure[]) =>
  figures.toSorted((a, b) => b.value - a.value || Date.parse(a.time) - Date.parse(b.time)).at(0);

/**
 * Turns the figure of a moment into its power.
 *
 * @param figure - Figure, in MW.
 * @returns When it was and its power.
 */
export const toPower = (figure: Figure) => ({ time: figure.time, power: figure.value });

/**
 * Turns the figure of an hour or a day into its energy, once the highest is found: rounding before
 * could change which one it is.
 *
 * @param figure - Figure, in MWh.
 * @returns When it was and its energy, with three decimals at most.
 */
export const toEnergy = (figure: Figure) => ({ time: figure.time, energy: sum([figure.value]) });
