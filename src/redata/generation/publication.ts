import { findMissing, getLastYear } from '../shared/periods.ts';
import type { Query } from '../shared/query.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestGeneration } from '../shared/technology-generation.ts';

/**
 * Finds the first day whose generation may not be there yet.
 *
 * @param query - Region, period and granularity of the generation.
 * @param today - Current day.
 * @returns The day, as YYYY-MM-DD: the points that reach it are partial.
 * @throws {Error} If REData fails.
 */
export const findPendingDay = async (query: Query, today: string) => {
  const { region, period, granularity } = query;
  const lastYear = getLastYear(today);
  const coversLastYear = period.start <= lastYear.start && period.end >= lastYear.end;
  const mayAddUpOnlyPublishedMonths =
    isCommunity(region) && granularity === 'year' && coversLastYear;

  if (!mayAddUpOnlyPublishedMonths) {
    return today;
  }

  const publishedMonths = await requestGeneration({
    region,
    period: lastYear,
    granularity: 'month',
  });

  const [unpublished] = findMissing(lastYear, 'month', publishedMonths);

  return unpublished?.start ?? today;
};
