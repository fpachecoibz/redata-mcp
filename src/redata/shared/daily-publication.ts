import { splitByPoint } from './periods.ts';
import type { Point } from './periods.ts';
import { findFirstUnfinishedDay } from './publication.ts';
import type { Query } from './query.ts';
import { requestIndicatorsInParts } from './request-in-parts.ts';

/**
 * Data that is published every day.
 */
type DailyData = 'demand' | 'generation' | 'balearic_link';

/**
 * Where REData publishes some daily data.
 */
type Series = Readonly<{
  /**
   * Path of the widget: its category and its name.
   */
  widget: string;

  /**
   * Code of the indicator.
   */
  indicatorId: string;
}>;

const seriesOf: Readonly<Record<DailyData, Series>> = {
  demand: { widget: 'demanda/evolucion', indicatorId: '10297' },
  generation: { widget: 'generacion/estructura-generacion', indicatorId: '10296' },
  balearic_link: { widget: 'intercambios/enlace-baleares', indicatorId: '1473' },
};

/**
 * What the daily data is asked for.
 */
type DailyQuery = Readonly<{
  /**
   * Spain or an electricity system, absent for the data that has only one region.
   */
  region?: Query['region'];

  /**
   * Range of days asked for.
   */
  period: Query['period'];
}>;

/**
 * Day with data.
 */
type Day = Point &
  Readonly<{
    /**
     * Whether it was not over at the last update of REData.
     */
    isUnfinished: boolean;
  }>;

/**
 * Finds the days that are not whole yet: those that were not over at the last update of REData, and
 * the last ones with no data.
 *
 * @param days - Days with data, with all the last ones.
 * @param today - Current day.
 * @returns The days, as YYYY-MM-DD and in any order. Today is always one of them.
 */
export const findPendingDays = (days: readonly Day[], today: string): readonly string[] => {
  const daysWithData = new Set(days.map(({ day }) => day));
  const lastDays = splitByPoint({ start: findFirstUnfinishedDay(today), end: today }, 'day');

  return [
    ...days.filter(({ isUnfinished }) => isUnfinished).map(({ day }) => day),
    ...lastDays.map(({ start }) => start).filter((day) => !daysWithData.has(day)),
  ];
};

/**
 * How far some daily data is published in the last days.
 */
export type DailyPublication = Readonly<{
  /**
   * Days with data, whole or not, as YYYY-MM-DD and in order.
   */
  daysWithData: readonly string[];

  /**
   * Days that are not whole yet, in the same format and in any order. Today is always one of them.
   */
  pendingDays: readonly string[];
}>;

/**
 * Requests which of the last days have their data published.
 *
 * @param data - Data asked for.
 * @param query - Region, if the data has several, and range of days asked for.
 * @param today - Current day.
 * @returns The days with data and the pending ones, both empty for a period that is old enough to be
 * published whole.
 * @throws {Error} If REData fails.
 */
export const requestDailyPublication = async (
  data: DailyData,
  query: DailyQuery,
  today: string,
): Promise<DailyPublication> => {
  const { widget, indicatorId } = seriesOf[data];
  const lastDays = { start: findFirstUnfinishedDay(today), end: today };

  if (query.period.end < lastDays.start) {
    return { daysWithData: [], pendingDays: [] };
  }

  const indicators = await requestIndicatorsInParts(widget, {
    ...query,
    period: lastDays,
    granularity: 'day',
  });

  const days = indicators.find(({ id }) => id === indicatorId)?.points ?? [];

  return { daysWithData: days.map(({ day }) => day), pendingDays: findPendingDays(days, today) };
};

/**
 * Requests which days are not whole yet, for the points that do not tell it.
 *
 * @param data - Data asked for.
 * @param query - Spain or an electricity system, period and granularity of the points.
 * @param today - Current day.
 * @returns The days, as YYYY-MM-DD and in any order. None by day, because those points tell it, or
 * for a period that is old enough to be published whole.
 * @throws {Error} If REData fails.
 */
export const requestPendingDays = async (
  data: DailyData,
  query: Query,
  today: string,
): Promise<readonly string[]> => {
  if (query.granularity === 'day') {
    return [];
  }

  const { pendingDays } = await requestDailyPublication(data, query, today);

  return pendingDays;
};
