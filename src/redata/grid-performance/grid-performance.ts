import { asCall } from '../shared/call.ts';
import {
  gridPublicationDelay,
  lacksMonths,
  requestGridPublication,
} from '../shared/grid-publication.ts';
import type { GridRegion } from '../shared/grid-region.schema.ts';
import { checkPeriod } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { findMissing, getToday, lastDayOf, splitByPoint } from '../shared/periods.ts';
import { noLateDataError } from '../shared/publication.ts';
import type { Publication } from '../shared/publication.ts';
import type { GridPerformance } from './grid-performance.schema.ts';
import { requestPerformance } from './published-performance.ts';
import type { GridPerformanceQuery, PerformancePoint } from './published-performance.ts';

const listMonthsWithData = (
  points: readonly PerformancePoint[],
  granularity: GridPerformanceQuery['granularity'],
  publication: Publication | undefined,
) =>
  points
    .flatMap(({ day }) => splitByPoint({ start: day, end: lastDayOf(day, granularity) }, 'month'))
    .filter(({ start }) => !publication || start < publication.firstPendingDay)
    .map(({ start }) => ({ day: start }));

const describePoint = (
  { day, ...point }: PerformancePoint,
  publication: Publication | undefined,
) => ({
  ...point,
  ...(lacksMonths(day, publication) && { partial: true as const }),
});

const sumPublished = (figures: ReadonlyArray<number | undefined>) => {
  const published = figures.filter((figure) => figure !== undefined);

  return published.length > 0 ? sum(published) : undefined;
};

const addUp = (points: readonly PerformancePoint[], missing: readonly Period[]) => {
  const outages = points.map((point) => point.outages);
  const energyNotSupplied = points.map((point) => point.energyNotSupplied);
  const isPartial = missing.length > 0 || [...outages, ...energyNotSupplied].includes(undefined);

  return {
    outages: sumPublished(outages),
    energyNotSupplied: sumPublished(energyNotSupplied),
    ...(isPartial && { partial: true as const }),
  };
};

const firstDays: Readonly<Record<GridRegion, string>> = {
  spain: '2015-01-01',
  mainland: '2005-01-01',
  canary_islands: '2006-01-01',
  balearic_islands: '2006-01-01',
};

/**
 * Gets how well the transmission grid of a region worked over a period.
 *
 * @param query - Region, period and granularity.
 * @returns The outages, the electricity not supplied, the interruption time and the unavailability.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getGridPerformance = asCall(
  async (query: GridPerformanceQuery): Promise<GridPerformance> => {
    const { region, period, granularity } = query;
    const today = getToday();
    const name = `data on the performance of the transmission grid of "${region}"`;

    checkPeriod(period, granularity, today, {
      name: `The ${name}`,
      firstDay: firstDays[region],
      isDaily: false,
    });

    const [points, publication] = await Promise.all([
      requestPerformance(query, today),
      granularity === 'year' ? requestGridPublication(query, today) : undefined,
    ]);

    if (points.length === 0) {
      throw noLateDataError(
        { name, delay: gridPublicationDelay },
        query,
        publication ?? (await requestGridPublication(query, today)),
      );
    }

    const missing = findMissing(
      period,
      'month',
      listMonthsWithData(points, granularity, publication),
    );

    return {
      ...query,
      energyUnit: 'MWh',
      timeUnit: 'min',
      unavailabilityUnit: '%',
      total: addUp(points, missing),
      points: points.map((point) => describePoint(point, publication)),
      missing,
    };
  },
);
