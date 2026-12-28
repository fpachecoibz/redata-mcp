import { asCall } from '../shared/call.ts';
import {
  gridPublicationDelay,
  lacksMonths,
  requestGridPublication,
} from '../shared/grid-publication.ts';
import { checkMonthsOrYears } from '../shared/limits.ts';
import { findMissing, getToday } from '../shared/periods.ts';
import { noLateDataError } from '../shared/publication.ts';
import type { Publication } from '../shared/publication.ts';
import type { GridSize } from './grid-size.schema.ts';
import { calculateGrowth } from './growth.ts';
import { requestLengths } from './published-lengths.ts';
import type { GridSizeQuery, LengthPoint } from './published-lengths.ts';

const describePoint = ({ day, ...point }: LengthPoint, publication: Publication | undefined) => ({
  ...point,
  ...(lacksMonths(day, publication) && { partial: true as const }),
});

/**
 * Gets how many kilometers of lines the transmission grid of a region has over a period.
 *
 * @param query - Region and period.
 * @returns The length of the lines each year, and how much it grew.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getGridSize = asCall(async (query: GridSizeQuery): Promise<GridSize> => {
  const { region, period } = query;
  const today = getToday();
  const granularity = 'year';
  const name = `data on the size of the transmission grid of "${region}"`;

  checkMonthsOrYears(period, granularity, today, {
    name: `The ${name}`,
    firstDay: '2005-01-01',
  });

  const [points, publication] = await Promise.all([
    requestLengths(query, today),
    requestGridPublication(query, today),
  ]);

  if (points.length === 0) {
    throw noLateDataError(
      { name, delay: gridPublicationDelay },
      { period, granularity },
      publication,
    );
  }

  return {
    region,
    period,
    granularity,
    unit: 'km',
    growth: calculateGrowth(points),
    points: points.map((point) => describePoint(point, publication)),
    missing: findMissing(period, granularity, points),
  };
});
