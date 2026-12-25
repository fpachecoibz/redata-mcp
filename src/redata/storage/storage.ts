import { hasDetailedPoints } from '../shared/detail.ts';
import { checkQuery } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import { getToday } from '../shared/periods.ts';
import { noLateDataError } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestByYear } from '../shared/request-by-year.ts';
import { requestBalance } from './balance.ts';
import type { BalancePoint, Flow } from './balance.ts';
import { findGaps, isPartial } from './gaps.ts';
import { requestPublication } from './publication.ts';
import { storageTechnologySchema } from './storage-technology.schema.ts';
import type { Storage } from './storage.schema.ts';

/**
 * Region, period and granularity of the storage to get.
 */
export type StorageQuery = Query;

const dataSeries = {
  name: 'Storage data',
  communityStart: { month: '2011-01-01', year: '2011-01-01' },
} as const;

const addUp = (flows: readonly Flow[]) => {
  const sumOf = (direction: Flow['direction']) => {
    const values = flows.filter((flow) => flow.direction === direction).map(({ value }) => value);

    return values.length > 0 ? sum(values) : undefined;
  };

  const delivered = sumOf('delivered');
  const consumed = sumOf('consumed');
  const netConsumed =
    delivered === undefined || consumed === undefined ? undefined : sum([consumed, -delivered]);

  return { delivered, consumed, netConsumed };
};

const addUpByTechnology = (flows: readonly Flow[]) =>
  Object.fromEntries(
    [...Map.groupBy(flows, ({ technology }) => technology)].map(([technology, itsFlows]) => [
      technology,
      addUp(itsFlows),
    ]),
  );

const sumIfComplete = (values: ReadonlyArray<number | undefined>) => {
  const figures = values.filter((value) => value !== undefined);

  return figures.length === values.length ? sum(figures) : undefined;
};

const addUpBalance = (points: readonly BalancePoint[]) => ({
  generation: sum(points.map(({ generation }) => generation)),
  netImports: sumIfComplete(points.map(({ netImports }) => netImports)),
  demand: sumIfComplete(points.map(({ demand }) => demand)),
});

/**
 * Gets the electricity that storage gave back to the grid and took from it in a region over a
 * period, by technology.
 *
 * @param query - Region, period and granularity.
 * @returns The storage, in MWh.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getStorage = async (query: StorageQuery): Promise<Storage> => {
  const { region, period, granularity } = query;
  const today = getToday();

  checkQuery(query, today, dataSeries);

  const [points, publication] = await Promise.all([
    requestByYear(query, requestBalance),
    requestPublication(query, today),
  ]);

  if (points.length === 0) {
    throw noLateDataError(
      {
        name: `storage data for "${region}"`,
        delay: isCommunity(region)
          ? 'Autonomous communities are published about four months late'
          : 'It is published a few days late',
      },
      query,
      publication?.generation,
    );
  }

  const isDetailed = hasDetailedPoints(period, granularity);
  const flows = points.flatMap((point) => point.flows);

  const missing = storageTechnologySchema.options.flatMap((technology) =>
    findGaps(technology, query, points, publication),
  );

  const describePoint = (point: BalancePoint) => ({
    time: point.time,
    ...addUp(point.flows),
    ...(isDetailed && { technologies: addUpByTechnology(point.flows) }),
    ...(isPartial(point, granularity, missing, publication) && { partial: true as const }),
  });

  return {
    ...query,
    unit: 'MWh',
    total: addUp(flows),
    technologies: addUpByTechnology(flows),
    ...(!isCommunity(region) && { balance: addUpBalance(points) }),
    points: points.filter((point) => point.flows.length > 0).map((point) => describePoint(point)),
    missing,
  };
};
