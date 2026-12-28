import type { BalancePoint } from '../shared/balance.ts';
import { findMonthsWithPendingDemand } from '../shared/community-demand.ts';
import { firstDayOfBalearicLink } from '../shared/limits.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, findMissing, findPointsWith, splitByPoint } from '../shared/periods.ts';
import { findFirstUnfinishedDay } from '../shared/publication.ts';
import { isCommunity } from '../shared/regions.ts';
import type { ComparedRegion } from './compared-region.schema.ts';

/**
 * What the balance of a region lacks in a period.
 */
type Gaps = Readonly<{
  /**
   * Parts of the period with no data.
   */
  missing: Period[];

  /**
   * Parts of the period with some data, but not all.
   */
  partialPeriods: Period[];

  /**
   * Whether the demand covers the same as the generation, so that they can be compared.
   */
  hasWholeDemand: boolean;
}>;

const lacksBalearicLink = (region: ComparedRegion, { day, netImports }: BalancePoint) =>
  region === 'balearic_islands' && day >= firstDayOfBalearicLink && netImports === undefined;

const findMonthsWithoutWholeDemand = (
  region: ComparedRegion,
  months: readonly BalancePoint[],
  period: Period,
  today: string,
): ReadonlySet<string> => {
  const monthsWithExchanges = months.filter(({ netImports }) => netImports !== undefined);

  return new Set([
    ...months
      .filter((month) => month.demand === undefined || lacksBalearicLink(region, month))
      .map(({ day }) => day),
    ...(isCommunity(region)
      ? findMonthsWithPendingDemand(monthsWithExchanges, today, period.start)
      : []),
  ]);
};

const joinMonths = (period: Period, months: ReadonlySet<string>) =>
  findMissing(
    period,
    'month',
    splitByPoint(period, 'month')
      .map(({ start }) => ({ day: start }))
      .filter(({ day }) => !months.has(day)),
  );

/**
 * Finds what the balance of a region lacks in a period.
 *
 * @param region - Region of the balance.
 * @param months - Months with data, in order.
 * @param period - Range of days asked for, of whole months.
 * @param today - Current day.
 * @returns The months with no data and those that are not whole, with those in a row joined.
 */
export const findGaps = (
  region: ComparedRegion,
  months: readonly BalancePoint[],
  period: Period,
  today: string,
): Gaps => {
  const withoutWholeDemand = findMonthsWithoutWholeDemand(region, months, period, today);
  const unfinished = findPointsWith([findFirstUnfinishedDay(today), today], 'month');

  const partialMonths = months
    .map(({ day }) => day)
    .filter((day) => withoutWholeDemand.has(day) || unfinished.has(day));

  return {
    missing: findMissing(period, 'month', months),
    partialPeriods: joinMonths(period, new Set(partialMonths)),
    hasWholeDemand: months.every(({ day }) => !withoutWholeDemand.has(day)),
  };
};

/**
 * Finds the last day up to which no region lacks anything.
 *
 * @param period - Range of days asked for.
 * @param gaps - What each region lacks in it.
 * @returns The day, as YYYY-MM-DD, or nothing when some region already lacks data on the first one.
 */
export const findCompleteUntil = (
  period: Period,
  gaps: ReadonlyArray<Pick<Gaps, 'missing' | 'partialPeriods'>>,
) => {
  const [firstIncompleteDay] = gaps
    .flatMap(({ missing, partialPeriods }) => [...missing, ...partialPeriods])
    .map(({ start }) => start)
    .toSorted();

  if (firstIncompleteDay === undefined) {
    return period.end;
  }

  return firstIncompleteDay > period.start ? addDays(firstIncompleteDay, -1) : undefined;
};
