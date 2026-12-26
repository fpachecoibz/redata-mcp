import type { Community } from '../shared/community.schema.ts';
import { sum } from '../shared/numbers.ts';
import type { Query } from '../shared/query.ts';
import type { Region } from '../shared/region.schema.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
import type { Indicator } from '../shared/request.ts';
import { storageTechnologySchema } from './storage-technology.schema.ts';
import type { StorageTechnology } from './storage-technology.schema.ts';

/**
 * Electricity that a technology exchanged with the grid in one direction, in a point.
 */
export type Flow = Readonly<{
  /**
   * Technology that stores the electricity.
   */
  technology: StorageTechnology;

  /**
   * Direction, seen from the grid.
   */
  direction: 'delivered' | 'consumed';

  /**
   * First day of the point, as YYYY-MM-DD.
   */
  day: string;

  /**
   * Energy, as a positive number.
   */
  value: number;
}>;

/**
 * Electricity balance of a point.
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

  /**
   * What storage consumed minus what it delivered, absent when it is not published.
   */
  netConsumed: number | undefined;

  /**
   * What storage delivered and consumed, only with the figures that exist.
   */
  flows: readonly Flow[];
}>;

/**
 * Codes of what each technology delivered and consumed.
 */
type TechnologyCodes = Readonly<
  Record<StorageTechnology, Readonly<Record<Flow['direction'], string>>>
>;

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

  /**
   * Code of what storage delivered minus what it consumed.
   */
  storage: string;

  /**
   * Codes of the storage by technology.
   */
  technologies: TechnologyCodes;
}>;

const technologyCodes: TechnologyCodes = {
  pumped_hydro: { delivered: '1445', consumed: '1472' },
  batteries: { delivered: '2180', consumed: '2181' },
};

const communityCodes: Codes = {
  generation: '10338',
  netImports: ['1722'],
  demand: '10339',
  storage: '10484',
  technologies: {
    pumped_hydro: { delivered: '1694', consumed: '1721' },
    batteries: { delivered: '2182', consumed: '2183' },
  },
};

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
    : {
        generation: '10296',
        netImports: netImportsCodes[region],
        demand: '10297',
        storage: '10483',
        technologies: technologyCodes,
      };

const directions = ['delivered', 'consumed'] as const;

const signs: Readonly<Record<Flow['direction'], 1 | -1>> = { delivered: 1, consumed: -1 };

const listFlows = (
  codes: TechnologyCodes,
  pointsOf: (code: string) => Indicator['points'],
): readonly Flow[] =>
  storageTechnologySchema.options.flatMap((technology) =>
    directions.flatMap((direction) =>
      pointsOf(codes[technology][direction]).map(({ day, value }) => ({
        technology,
        direction,
        day,
        value: value * signs[direction],
      })),
    ),
  );

/**
 * Requests the electricity balance of a region to REData.
 *
 * @param query - Region, period and granularity.
 * @returns The points that have generation, in order.
 * @throws {Error} If REData fails.
 */
export const requestBalance = async (query: Query): Promise<readonly BalancePoint[]> => {
  const indicators = await requestIndicatorsInParts('balance/balance-electrico', query);
  const codes = findCodes(query.region);

  const pointsOf = (code: string) => indicators.find(({ id }) => id === code)?.points ?? [];

  const flowsByDay = Map.groupBy(listFlows(codes.technologies, pointsOf), ({ day }) => day);
  const importsByDay = Map.groupBy(codes.netImports.flatMap(pointsOf), ({ day }) => day);
  const demandByDay = new Map(pointsOf(codes.demand).map(({ day, value }) => [day, value]));
  const netConsumedByDay = new Map(pointsOf(codes.storage).map(({ day, value }) => [day, -value]));

  return pointsOf(codes.generation).map(({ day, time, value, isUnfinished }) => {
    const netImports = importsByDay.get(day)?.map((point) => point.value);

    return {
      day,
      time,
      isUnfinished,
      generation: value,
      netImports: netImports && sum(netImports),
      demand: demandByDay.get(day),
      netConsumed: netConsumedByDay.get(day),
      flows: flowsByDay.get(day) ?? [],
    };
  });
};
