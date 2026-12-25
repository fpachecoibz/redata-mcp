import { findFirstRecentDay, findPublication } from '../shared/publication.ts';
import type { Publication } from '../shared/publication.ts';
import { requestIndicators } from '../shared/request.ts';

/**
 * Requests how far the exchanges are published, which the points by month and year do not say.
 *
 * @param today - Current day.
 * @returns The point that the publication has reached.
 * @throws {Error} If REData fails.
 */
export const requestPublication = async (today: string): Promise<Publication> => {
  const firstRecentDay = findFirstRecentDay(today);

  const indicators = await requestIndicators('intercambios/frontera-fisicos', {
    period: { start: firstRecentDay, end: today },
    granularity: 'day',
  });

  return findPublication(
    indicators.flatMap(({ points }) => points),
    firstRecentDay,
  );
};
