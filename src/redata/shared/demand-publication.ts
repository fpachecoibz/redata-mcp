import { requestMeteredDemand } from './metered-demand.ts';
import type { Period } from './period.schema.ts';
import { addDays, splitByPoint } from './periods.ts';
import type { Region } from './region.schema.ts';

/**
 * How far the demand by day is published in the last days.
 */
export type DemandPublication = Readonly<{
  /**
   * Days with data, whole or not, as YYYY-MM-DD and in order.
   */
  daysWithData: readonly string[];

  /**
   * Days with no data, or not over at the last update of REData, in the same format and order. Today
   * is always one of them.
   */
  pendingDays: readonly string[];
}>;

const maxDaysToPublish = 10;

/**
 * Requests which of the last days have their demand published.
 *
 * @param region - Spain or an electricity system.
 * @param period - Range of days asked for.
 * @param today - Current day.
 * @returns The days with data and the pending ones, both empty for a period that is old enough to be
 * published whole.
 * @throws {Error} If REData fails.
 */
export const requestDemandPublication = async (
  region: Region,
  period: Period,
  today: string,
): Promise<DemandPublication> => {
  const recentPeriod = { start: addDays(today, -maxDaysToPublish), end: today };

  if (period.end < recentPeriod.start) {
    return { daysWithData: [], pendingDays: [] };
  }

  const points = await requestMeteredDemand(
    { region, period: recentPeriod, granularity: 'day' },
    today,
  );

  const wholeDays = new Set(points.filter(({ isWhole }) => isWhole).map(({ day }) => day));

  return {
    daysWithData: points.map(({ day }) => day),
    pendingDays: splitByPoint(recentPeriod, 'day')
      .map(({ start }) => start)
      .filter((day) => !wholeDays.has(day)),
  };
};
