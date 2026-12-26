import { findMonthsWithPendingDemand } from '../shared/community-demand.ts';
import type { Community } from '../shared/community.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { getLastYear } from '../shared/periods.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';

const exchangesId = '1722';

/**
 * Requests which months of an autonomous community do not have all their demand yet.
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

  const indicators = await requestIndicatorsInParts('balance/balance-electrico', {
    region: community,
    period: { start, end: today },
    granularity: 'month',
  });

  const monthsWithExchanges = indicators.find(({ id }) => id === exchangesId)?.points ?? [];

  return findMonthsWithPendingDemand(monthsWithExchanges, today);
};
