import { findPendingDays } from '../shared/daily-publication.ts';
import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import {
  findFirstRecentDay,
  findFirstUnfinishedDay,
  findPublication,
} from '../shared/publication.ts';
import type { Publication } from '../shared/publication.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
import { requestIndicators } from '../shared/request.ts';
import type { ExchangeKind } from './exchange-kind.schema.ts';
import { scheduledFlowIds } from './flows.ts';

/**
 * What is known of the publication of the exchanges of a period.
 */
type ExchangesPublication = Readonly<{
  /**
   * First day whose data may not be published yet, as YYYY-MM-DD.
   */
  firstRecentDay: string;

  /**
   * Point that the publication has reached, absent when it was not asked for.
   */
  reached: Publication | undefined;

  /**
   * Days that are not whole yet, as YYYY-MM-DD and in any order, only of the scheduled exchanges:
   * those of the physical ones are not published at all.
   */
  pendingDays: readonly string[];
}>;

/**
 * Requests how far the physical exchanges are published, with their lines, because all of them are
 * published at the same time.
 *
 * @param today - Current day.
 * @returns The point that the publication has reached.
 * @throws {Error} If REData fails.
 */
export const requestPhysicalPublication = async (today: string): Promise<Publication> => {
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

const requestLastScheduledDays = async (today: string) => {
  const indicators = await requestIndicatorsInParts('intercambios/todas-fronteras-programados', {
    period: { start: findFirstUnfinishedDay(today), end: today },
    granularity: 'day',
  });

  const points = indicators
    .filter(({ id }) => scheduledFlowIds.includes(id))
    .flatMap((indicator) => indicator.points);

  return [...Map.groupBy(points, ({ day }) => day)].map(([day, flows]) => ({
    day,
    isUnfinished: flows.every(({ isUnfinished }) => isUnfinished),
  }));
};

const requestScheduledPublication = async (
  period: Period,
  today: string,
): Promise<ExchangesPublication> => {
  const firstUnfinishedDay = findFirstUnfinishedDay(today);

  if (period.end < firstUnfinishedDay) {
    return { firstRecentDay: firstUnfinishedDay, reached: undefined, pendingDays: [] };
  }

  const lastDays = await requestLastScheduledDays(today);
  const reached = findPublication(lastDays, firstUnfinishedDay);

  return {
    firstRecentDay: reached.firstPendingDay,
    reached,
    pendingDays: findPendingDays(lastDays, today),
  };
};

/**
 * Requests what the points do not say of their publication: how far the physical exchanges are
 * published, by month and year, and which days of the scheduled ones are not whole yet.
 *
 * @param kind - What the figures measure.
 * @param period - Range of days asked for.
 * @param granularity - Size of each point.
 * @param today - Current day.
 * @returns What is known of the publication, with no request for a period that is old enough to be
 * published whole.
 * @throws {Error} If REData fails.
 */
export const requestPublication = async (
  kind: ExchangeKind,
  period: Period,
  granularity: Granularity,
  today: string,
): Promise<ExchangesPublication> => {
  if (kind === 'scheduled') {
    return requestScheduledPublication(period, today);
  }

  const firstRecentDay = findFirstRecentDay(today);
  const mayHideDaysNotPublished = period.end >= firstRecentDay && granularity !== 'day';

  return {
    firstRecentDay,
    reached: mayHideDaysNotPublished ? await requestPhysicalPublication(today) : undefined,
    pendingDays: [],
  };
};
