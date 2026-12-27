import type { GridRegion } from './grid-region.schema.ts';
import type { Period } from './period.schema.ts';
import { getLastYear, lastDayOf } from './periods.ts';
import { findFirstRecentDay, findLastFinishedDay, findPublication } from './publication.ts';
import type { Publication } from './publication.ts';
import { requestIndicators } from './request.ts';

/**
 * How late the data on the transmission grid is published, to start a sentence with.
 */
export const gridPublicationDelay = 'Each month is published during the next one';

/**
 * What the data on the transmission grid is asked for.
 */
type GridQuery = Readonly<{
  /**
   * Part of Spain where the grid is.
   */
  region: GridRegion;

  /**
   * Range of days asked for.
   */
  period: Period;
}>;

/**
 * Requests how far the data on the transmission grid is published, which the points by year do not
 * say. All of it is published at the same time, by whole months.
 *
 * @param query - Region and period asked for.
 * @param today - Current day.
 * @returns The point that the publication has reached, or nothing for a period that is old enough to
 * be published whole.
 * @throws {Error} If REData fails.
 */
export const requestGridPublication = async (
  query: GridQuery,
  today: string,
): Promise<Publication | undefined> => {
  const { region, period } = query;

  if (period.end < findFirstRecentDay(today)) {
    return undefined;
  }

  const { start } = getLastYear(today);

  const indicators = await requestIndicators('transporte/numero-cortes', {
    region,
    period: { start, end: findLastFinishedDay(today) },
    granularity: 'month',
  });

  return findPublication(
    indicators.flatMap(({ points }) => points.map(({ day }) => ({ day: lastDayOf(day, 'month') }))),
    start,
  );
};

/**
 * Tells whether a year has months that are not published yet.
 *
 * @param year - Any day of the year.
 * @param publication - Point that the publication has reached, absent for a period that is old enough
 * to be published whole.
 * @returns Whether its last month is still to be published.
 */
export const lacksMonths = (year: string, publication: Publication | undefined) =>
  publication !== undefined && lastDayOf(year, 'year') >= publication.firstPendingDay;
