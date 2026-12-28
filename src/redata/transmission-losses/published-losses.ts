import type { Period } from '../shared/period.schema.ts';
import { splitByPoint } from '../shared/periods.ts';
import { planRanges } from './ranges.ts';
import { requestIsland, requestRegion } from './requests.ts';
import type { TransmissionLossesQuery } from './requests.ts';
import { findMainland } from './systems.ts';
import type { SystemFigures } from './systems.ts';

/**
 * Losses published for some days, and those of each electricity system.
 */
export type Piece = Readonly<{
  /**
   * Days it covers: a month, or only one day.
   */
  days: Period;

  /**
   * Electricity lost, in MWh.
   */
  losses: number;

  /**
   * Figures of every electricity system of the region, also of those with no losses.
   */
  systems: readonly SystemFigures[];
}>;

const islands = ['canary_islands', 'balearic_islands'] as const;

/**
 * Requests the losses and the demand of a region to REData, in pieces that tell which days they
 * cover.
 *
 * @param query - Region, period and granularity.
 * @param today - Current day.
 * @returns The pieces with losses, in order.
 * @throws {Error} If REData fails.
 */
export const requestPieces = async (
  query: TransmissionLossesQuery,
  today: string,
): Promise<readonly Piece[]> => {
  const { region, period, granularity } = query;
  const ranges = planRanges(period, granularity, today);
  const islandsInside = region === 'spain' ? islands : [];

  const [findFigures, findersOfIslands] = await Promise.all([
    requestRegion(region, ranges, granularity),
    Promise.all(islandsInside.map(async (island) => requestIsland(island, ranges))),
  ]);

  const findSystems = (day: string): readonly SystemFigures[] => {
    const figures = findFigures(day);

    if (region !== 'spain') {
      return [{ system: region, ...figures }];
    }

    const figuresOfIslands = findersOfIslands.map((findIsland) => findIsland(day));

    return [findMainland(figures, figuresOfIslands), ...figuresOfIslands];
  };

  const parts = [
    ...ranges.months.flatMap((range) => splitByPoint(range, 'month')),
    ...ranges.days.flatMap((range) => splitByPoint(range, 'day')),
  ];

  return parts.flatMap((days) => {
    const { losses } = findFigures(days.start);

    return losses === undefined ? [] : [{ days, losses, systems: findSystems(days.start) }];
  });
};
