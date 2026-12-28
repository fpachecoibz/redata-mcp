import { ifPublished, sum } from '../shared/numbers.ts';
import type { GridSystem } from './grid-system.schema.ts';

/**
 * Losses and demand published for the same days, in MWh.
 */
export type Figures = Readonly<{
  /**
   * Electricity lost, absent when it is not published.
   */
  losses: number | undefined;

  /**
   * Demand, absent when it is not published.
   */
  demand: number | undefined;
}>;

/**
 * Losses and demand of an electricity system.
 */
export type SystemFigures = Figures &
  Readonly<{
    /**
     * Electricity system they are about.
     */
    system: GridSystem;
  }>;

const subtract = (total: number, parts: ReadonlyArray<number | undefined>) =>
  sum([total, ...parts.map((part = 0) => -part)]);

/**
 * Works out the figures of the mainland from those of Spain, whose losses add up the systems that
 * have them without telling which ones.
 *
 * @param spain - Figures of Spain.
 * @param islands - Figures of the island systems for the same days.
 * @returns The figures of the mainland, with no losses when those of Spain are only of the islands.
 */
export const findMainland = (spain: Figures, islands: readonly SystemFigures[]): SystemFigures => {
  const losses = ifPublished(spain.losses, (total) =>
    subtract(
      total,
      islands.map((island) => island.losses),
    ),
  );

  const demand = ifPublished(spain.demand, (total) =>
    subtract(
      total,
      islands.map((island) => island.demand),
    ),
  );

  return { system: 'mainland', losses: losses === 0 ? undefined : losses, demand };
};

/**
 * Takes the figures that can be compared, which are those of the systems that have both.
 *
 * @param systems - Figures of each system.
 * @returns The losses and the demand of each of those systems.
 */
export const takeComparable = (systems: readonly SystemFigures[]) =>
  systems.flatMap(({ losses, demand }) =>
    losses === undefined || demand === undefined ? [] : [{ losses, demand }],
  );
