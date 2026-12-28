import { joinBalance } from '../shared/balance.ts';
import type { BalancePoint as SharedBalancePoint } from '../shared/balance.ts';
import type { Query } from '../shared/query.ts';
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
 * Electricity balance of a point, with its storage.
 */
export type BalancePoint = SharedBalancePoint &
  Readonly<{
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
 * Codes of the indicators of the storage of a region.
 */
type Codes = Readonly<{
  /**
   * Code of what storage delivered minus what it consumed.
   */
  storage: string;

  /**
   * Codes of the storage by technology.
   */
  technologies: TechnologyCodes;
}>;

const codesOfSpainAndItsSystems: Codes = {
  storage: '10483',
  technologies: {
    pumped_hydro: { delivered: '1445', consumed: '1472' },
    batteries: { delivered: '2180', consumed: '2181' },
  },
};

const communityCodes: Codes = {
  storage: '10484',
  technologies: {
    pumped_hydro: { delivered: '1694', consumed: '1721' },
    batteries: { delivered: '2182', consumed: '2183' },
  },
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
 * Requests the electricity balance of a region to REData, with its storage.
 *
 * @param query - Region, period and granularity.
 * @returns The points that have generation, in order.
 * @throws {Error} If REData fails.
 */
export const requestBalance = async (query: Query): Promise<readonly BalancePoint[]> => {
  const indicators = await requestIndicatorsInParts('balance/balance-electrico', query);
  const codes = isCommunity(query.region) ? communityCodes : codesOfSpainAndItsSystems;

  const pointsOf = (code: string) => indicators.find(({ id }) => id === code)?.points ?? [];

  const flowsByDay = Map.groupBy(listFlows(codes.technologies, pointsOf), ({ day }) => day);
  const netConsumedByDay = new Map(pointsOf(codes.storage).map(({ day, value }) => [day, -value]));

  const addStorage = (point: SharedBalancePoint): BalancePoint => ({
    ...point,
    netConsumed: netConsumedByDay.get(point.day),
    flows: flowsByDay.get(point.day) ?? [],
  });

  return joinBalance(indicators, query.region).map((point) => addStorage(point));
};
