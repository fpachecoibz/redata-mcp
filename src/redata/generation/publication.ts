import { requestPendingDays } from '../shared/daily-publication.ts';
import { findMissing, getLastYear } from '../shared/periods.ts';
import type { Query } from '../shared/query.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestGeneration } from '../shared/technology-generation.ts';

const requestUnpublishedMonths = async ({ region, period, granularity }: Query, today: string) => {
  const lastYear = getLastYear(today);
  const coversLastYear = period.start <= lastYear.start && period.end >= lastYear.end;
  const mayAddUpOnlyPublishedMonths = granularity === 'year' && coversLastYear;

  if (!mayAddUpOnlyPublishedMonths) {
    return [];
  }

  const publishedMonths = await requestGeneration({
    region,
    period: lastYear,
    granularity: 'month',
  });

  return findMissing(lastYear, 'month', publishedMonths).map(({ start }) => start);
};

/**
 * Requests which days of the generation are not whole yet, for the points that do not tell it.
 *
 * @param query - Region, period and granularity of the generation.
 * @param today - Current day.
 * @returns The days, as YYYY-MM-DD, with only the first one of several months in a row: the points
 * that have any of them are partial.
 * @throws {Error} If REData fails.
 */
export const requestPendingGeneration = async (
  query: Query,
  today: string,
): Promise<readonly string[]> =>
  isCommunity(query.region)
    ? [today, ...(await requestUnpublishedMonths(query, today))]
    : requestPendingDays('generation', query, today);
