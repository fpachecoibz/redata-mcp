import type { Community } from './community.schema.ts';
import { sum } from './numbers.ts';
import type { Region } from './region.schema.ts';
import { isCommunity } from './regions.ts';
import type { IndicatorInParts } from './request-in-parts.ts';

/**
 * Generation, net imports and demand of a point.
 */
export type BalancePoint = Readonly<{
  /**
   * First day of the point, as YYYY-MM-DD.
   */
  day: string;

  /**
   * Start of the point, in ISO 8601 with the Madrid offset.
   */
  time: string;

  /**
   * Whether it is of a day that was not over at the last update of REData, which only the points by
   * day tell.
   */
  isUnfinished: boolean;

  /**
   * Electricity generated, without what storage delivered.
   */
  generation: number;

  /**
   * Imports minus exports, absent when there is no figure.
   */
  netImports: number | undefined;

  /**
   * Electricity consumed, without what storage took from the grid, absent when there is no figure.
   */
  demand: number | undefined;
}>;

/**
 * Codes of the indicators of the balance of a region.
 */
type Codes = Readonly<{
  /**
   * Code of the total generation.
   */
  generation: string;

  /**
   * Codes of the exchanges with other countries and with the rest of Spain.
   */
  netImports: readonly string[];

  /**
   * Code of the demand.
   */
  demand: string;
}>;

const communityCodes: Codes = { generation: '10338', netImports: ['1722'], demand: '10339' };

const linkWithBalearicIslands = '1473';

const linksWithOtherCountries = '1474';

const netImportsCodes: Readonly<Record<Exclude<Region, Community>, readonly string[]>> = {
  spain: [linksWithOtherCountries],
  mainland: [linkWithBalearicIslands, linksWithOtherCountries],
  balearic_islands: [linkWithBalearicIslands],
  canary_islands: [],
  ceuta: [],
  melilla: [],
};

const findCodes = (region: Region): Codes =>
  isCommunity(region)
    ? communityCodes
    : { generation: '10296', netImports: netImportsCodes[region], demand: '10297' };

/**
 * Joins the indicators of the electricity balance of a region into points.
 *
 * @param indicators - Indicators of the balance.
 * @param region - Region they are of, which decides their codes.
 * @returns The points that have generation, in order.
 */
export const joinBalance = (
  indicators: readonly IndicatorInParts[],
  region: Region,
): readonly BalancePoint[] => {
  const codes = findCodes(region);

  const pointsOf = (code: string) => indicators.find(({ id }) => id === code)?.points ?? [];

  const importsByDay = Map.groupBy(codes.netImports.flatMap(pointsOf), ({ day }) => day);
  const demandByDay = new Map(pointsOf(codes.demand).map(({ day, value }) => [day, value]));

  return pointsOf(codes.generation).map(({ day, time, value, isUnfinished }) => {
    const netImports = importsByDay.get(day)?.map((point) => point.value);

    return {
      day,
      time,
      isUnfinished,
      generation: value,
      netImports: netImports && sum(netImports),
      demand: demandByDay.get(day),
    };
  });
};
