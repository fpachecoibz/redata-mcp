import { firstDayOf, getLastYear, lastDayOf } from '../shared/periods.ts';
import { findFirstRecentDay, findPublication } from '../shared/publication.ts';
import type { Publication } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import { isCommunity } from '../shared/regions.ts';
import { requestBalance } from './balance.ts';
import type { StorageTechnology } from './storage-technology.schema.ts';

/**
 * Point that the publication of the electricity balance has reached.
 */
export type BalancePublication = Readonly<{
  /**
   * How far the generation is published, and with it the balance.
   */
  generation: Publication;

  /**
   * First day of each technology not published yet, as YYYY-MM-DD.
   */
  firstPendingDays: Readonly<Record<StorageTechnology, string>>;

  /**
   * First day of the last month with battery figures, as YYYY-MM-DD, which are provisional until
   * REData closes that month, absent when there are none in the last days.
   */
  firstProvisionalBatteryDay: string | undefined;
}>;

/**
 * Requests how far the electricity balance is published, which REData does not say.
 *
 * @param query - Region and period asked for.
 * @param today - Current day.
 * @returns The point that the publication has reached, or nothing for a period that is old enough to
 * be published whole.
 * @throws {Error} If REData fails.
 */
export const requestPublication = async (
  query: Pick<Query, 'region' | 'period'>,
  today: string,
): Promise<BalancePublication | undefined> => {
  const { region, period } = query;
  const hasOnlyMonths = isCommunity(region);
  const start = hasOnlyMonths ? getLastYear(today).start : findFirstRecentDay(today);

  if (period.end < start) {
    return undefined;
  }

  const granularity = hasOnlyMonths ? 'month' : 'day';
  const points = await requestBalance({ region, period: { start, end: today }, granularity });

  const generation = findPublication(
    points.map(({ day }) => ({ day: lastDayOf(day, granularity) })),
    start,
  );

  if (hasOnlyMonths) {
    const { firstPendingDay } = generation;

    return {
      generation,
      firstPendingDays: { pumped_hydro: firstPendingDay, batteries: firstPendingDay },
      firstProvisionalBatteryDay: undefined,
    };
  }

  const findPublicationOf = (technology: StorageTechnology) =>
    findPublication(
      points.filter(({ flows }) => flows.some((flow) => flow.technology === technology)),
      generation.firstPendingDay,
    );

  const batteries = findPublicationOf('batteries');

  return {
    generation,
    firstPendingDays: {
      pumped_hydro: findPublicationOf('pumped_hydro').firstPendingDay,
      batteries: batteries.firstPendingDay,
    },
    firstProvisionalBatteryDay: batteries.lastDay && firstDayOf(batteries.lastDay, 'month'),
  };
};
