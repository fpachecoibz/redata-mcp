import type { Community } from '../shared/community.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { getLastYear, splitByPoint } from '../shared/periods.ts';
import { findPublication } from '../shared/publication.ts';
import type { Publication } from '../shared/publication.ts';
import { requestIndicators } from '../shared/request.ts';

const exchangesId = '1722';

const requestMonthsWithExchanges = async (
  community: Community,
  period: Period,
  deadline: AbortSignal,
) => {
  const indicators = await requestIndicators(
    'balance/balance-electrico',
    { region: community, period, granularity: 'month' },
    deadline,
  );

  const exchanges = indicators.find(({ id }) => id === exchangesId)?.points ?? [];

  return new Set(exchanges.map(({ day }) => day));
};

/**
 * Requests how far the demand of an autonomous community is published, which is as far as the
 * exchanges that REData calculates it with.
 *
 * @param community - Autonomous community.
 * @param period - Range of days asked for.
 * @param today - Current day.
 * @param deadline - Deadline to answer by.
 * @returns The end of the finished months in a row with exchanges, or nothing for a period that is
 * old enough to be published whole.
 * @throws {Error} If REData fails.
 */
export const requestPublication = async (
  community: Community,
  period: Period,
  today: string,
  deadline: AbortSignal,
): Promise<Publication | undefined> => {
  const { start } = getLastYear(today);

  if (period.end < start) {
    return undefined;
  }

  const recentPeriod = { start, end: today };
  const monthsWithExchanges = await requestMonthsWithExchanges(community, recentPeriod, deadline);
  const months = splitByPoint(recentPeriod, 'month');

  const firstPendingMonth = months.findIndex(
    (month) => month.end === today || !monthsWithExchanges.has(month.start),
  );

  return findPublication(
    months.slice(0, firstPendingMonth).map(({ end }) => ({ day: end })),
    start,
  );
};
