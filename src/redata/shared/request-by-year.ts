import { splitByYear } from './periods.ts';
import type { Point } from './periods.ts';
import type { Query } from './query.ts';

/**
 * Requests the points of a query with one request per calendar year, in parallel, because REData
 * can take over a minute to answer several years at once.
 *
 * @param query - Region, period and granularity.
 * @param requestPoints - Requests the points of a query to REData.
 * @returns The points of all the years, in order.
 * @throws {Error} If REData fails in any of the years.
 */
export const requestByYear = async <YearPoint extends Point>(
  query: Query,
  requestPoints: (query: Query) => Promise<readonly YearPoint[]>,
): Promise<readonly YearPoint[]> => {
  const pointsByYear = await Promise.all(
    splitByYear(query.period).map(async (period) => requestPoints({ ...query, period })),
  );

  return pointsByYear.flat();
};
