import { splitByPoint } from '../shared/periods.ts';
import { findPublication } from '../shared/publication.ts';
import type { Publication } from '../shared/publication.ts';
import { findFirstRecentDay } from './ranges.ts';
import { requestRegion } from './requests.ts';
import type { TransmissionLossesQuery } from './requests.ts';

/**
 * Requests how far the losses of a region are published, to explain why a period has none.
 *
 * @param query - Region and period with no losses.
 * @param today - Current day.
 * @returns The point that the publication has reached, or nothing for a period that is old enough to
 * be published whole.
 * @throws {Error} If REData fails.
 */
export const requestPublication = async (
  query: Pick<TransmissionLossesQuery, 'region' | 'period'>,
  today: string,
): Promise<Publication | undefined> => {
  const { region, period } = query;
  const firstRecentDay = findFirstRecentDay(today);

  if (period.end < firstRecentDay) {
    return undefined;
  }

  const recentDays = { start: firstRecentDay, end: today };
  const findFigures = await requestRegion(region, { months: [], days: [recentDays] }, 'month');

  const daysWithLosses = splitByPoint(recentDays, 'day')
    .map(({ start }) => ({ day: start }))
    .filter(({ day }) => findFigures(day).losses !== undefined);

  return findPublication(daysWithLosses, firstRecentDay);
};
