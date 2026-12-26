import { asCall } from '../shared/call.ts';
import { hasDetailedPoints } from '../shared/detail.ts';
import { checkQuery } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import { findPointsWith, getToday } from '../shared/periods.ts';
import { noLateDataError } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestBalance } from './balance.ts';
import type { BalancePoint, Flow } from './balance.ts';
import { findGaps, lacksDays } from './gaps.ts';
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

const sumPublished = (values: ReadonlyArray<number | undefined>) => {
  const figures = values.filter((value) => value !== undefined);

  return figures.length > 0 ? sum(figures) : undefined;
};

const addUpFlows = (flows: readonly Flow[]) => {
  const sumOf = (direction: Flow['direction']) =>
    sumPublished(flows.filter((flow) => flow.direction === direction).map(({ value }) => value));

  return { delivered: sumOf('delivered'), consumed: sumOf('consumed') };
};

const addUp = (points: readonly BalancePoint[]) => ({
  ...addUpFlows(points.flatMap(({ flows }) => flows)),
  netConsumed: sumPublished(points.map(({ netConsumed }) => netConsumed)),
});

const addUpTechnology = (flows: readonly Flow[]) => {
  const { delivered, consumed } = addUpFlows(flows);
  const netConsumed =
    delivered === undefined || consumed === undefined ? undefined : sum([consumed, -delivered]);

  return { delivered, consumed, netConsumed };
};

const addUpByTechnology = (points: readonly BalancePoint[]) => {
  const flows = points.flatMap((point) => point.flows);

  return Object.fromEntries(
    [...Map.groupBy(flows, ({ technology }) => technology)].map(([technology, itsFlows]) => [
      technology,
      addUpTechnology(itsFlows),
    ]),
  );
};

const addUpBalance = (points: readonly BalancePoint[], hasPendingDays: boolean) => {
  const isPartialBalance = hasPendingDays || points.some(({ demand }) => demand === undefined);

  return {
    generation: sum(points.map(({ generation }) => generation)),
    netImports: sumPublished(points.map(({ netImports }) => netImports)),
    demand: sumPublished(points.map(({ demand }) => demand)),
    ...(isPartialBalance && { partial: true as const }),
  };
};

const hasStorage = ({ flows, netConsumed }: BalancePoint) =>
  flows.length > 0 || netConsumed !== undefined;

/**
 * Gets the electricity that storage gave back to the grid and took from it in a region over a
 * period, by technology.
 *
 * @param query - Region, period and granularity.
 * @returns The storage, in MWh.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getStorage = asCall(async (query: StorageQuery): Promise<Storage> => {
  const { region, period, granularity } = query;
  const today = getToday();

  checkQuery(query, today, dataSeries);

  const [points, publication] = await Promise.all([
    requestBalance(query),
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

  const missing = storageTechnologySchema.options.flatMap((technology) =>
    findGaps(technology, query, points, publication),
  );

  const pendingPoints = findPointsWith(publication?.pendingDays ?? [], granularity);

  const hasPendingBalance =
    publication?.pendingBalanceDays.some((day) => day >= period.start && day <= period.end) ??
    false;

  const isPartial = (day: string) => pendingPoints.has(day) || lacksDays(day, granularity, missing);

  const describePoint = (point: BalancePoint) => ({
    time: point.time,
    ...addUp([point]),
    ...(isDetailed && { technologies: addUpByTechnology([point]) }),
    ...(isPartial(point.day) && { partial: true as const }),
  });

  return {
    ...query,
    unit: 'MWh',
    total: addUp(points),
    technologies: addUpByTechnology(points),
    balance: addUpBalance(points, hasPendingBalance),
    points: points.filter(hasStorage).map((point) => describePoint(point)),
    missing,
  };
});
