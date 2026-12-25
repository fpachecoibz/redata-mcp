import type { Community } from '../shared/community.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { firstDayOf, getLastYear, splitByPoint } from '../shared/periods.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';

const exchangesId = '1722';

const requestMonthsWithExchanges = async (community: Community, period: Period) => {
  const indicators = await requestIndicatorsInParts('balance/balance-electrico', {
    region: community,
    period,
    granularity: 'month',
  });

  const exchanges = indicators.find(({ id }) => id === exchangesId)?.points ?? [];

  return new Set(exchanges.map(({ day }) => day));
};

/**
 * Requests which months of an autonomous community do not have all their demand yet: the current one,
 * and those without the exchanges that REData calculates the demand with.
 *
 * @param community - Autonomous community.
 * @param period - Range of days asked for.
 * @param today - Current day.
 * @returns The first day of each of those months since last year, or none for a period that is old
 * enough to be published whole.
 * @throws {Error} If REData fails.
 */
export const requestPendingMonths = async (
  community: Community,
  period: Period,
  today: string,
): Promise<readonly string[]> => {
  const { start } = getLastYear(today);

  if (period.end < start) {
    return [];
  }

  const recentPeriod = { start, end: today };
  const monthsWithExchanges = await requestMonthsWithExchanges(community, recentPeriod);
  const currentMonth = firstDayOf(today, 'month');

  return splitByPoint(recentPeriod, 'month')
    .map((month) => month.start)
    .filter((month) => month === currentMonth || !monthsWithExchanges.has(month));
};
