import type { Granularity } from './granularity.schema.ts';
import { addDays, firstDayOf, lastDayOf } from './periods.ts';
import type { Point } from './periods.ts';
import type { Query } from './query.ts';
import { isCommunity } from './regions.ts';

const maxDaysToPublish = 60;

/**
 * Finds the first day whose data may not be published yet, for the data that is published late.
 *
 * @param today - Current day.
 * @returns The day, as YYYY-MM-DD.
 */
export const findFirstRecentDay = (today: string) => addDays(today, -maxDaysToPublish);

const maxDaysToFinish = 10;

/**
 * Finds the first day that may not be published whole yet, for the data that is published every day.
 *
 * @param today - Current day.
 * @returns The day, as YYYY-MM-DD.
 */
export const findFirstUnfinishedDay = (today: string) => addDays(today, -maxDaysToFinish);

/**
 * Finds the last day that can be published, for the data that is published by whole months.
 *
 * @param today - Current day.
 * @returns The last day of the month before the current one, as YYYY-MM-DD.
 */
export const findLastFinishedDay = (today: string) => addDays(firstDayOf(today, 'month'), -1);

/**
 * Advises on an earlier period, for a query whose period has no data yet. It is the shortest one with
 * whole points, so every limit accepts it.
 *
 * @param day - Day that can have data, before the period of the query.
 * @param granularity - Size of the points that the period cannot cut.
 * @returns What to use, as a sentence.
 */
export const adviseEarlierPeriod = (day: string, granularity: Granularity) =>
  `Use an earlier period, such as ${firstDayOf(day, granularity)} to ${lastDayOf(day, granularity)}.`;

/**
 * Point that the publication of late data has reached.
 */
export type Publication = Readonly<{
  /**
   * Last day with data, as YYYY-MM-DD.
   */
  lastDay: string | undefined;

  /**
   * First day not published yet, as YYYY-MM-DD.
   */
  firstPendingDay: string;
}>;

/**
 * Finds how far late data is published.
 *
 * @param points - Points with data, by day or by hour, from the first recent day at the latest.
 * @param firstRecentDay - First day that may not be published yet.
 * @returns The point that the publication has reached.
 */
export const findPublication = (points: readonly Point[], firstRecentDay: string): Publication => {
  const lastDay = points
    .map(({ day }) => day)
    .toSorted()
    .at(-1);

  return { lastDay, firstPendingDay: lastDay ? addDays(lastDay, 1) : firstRecentDay };
};

const explainPublication = (
  { lastDay, firstPendingDay }: Publication,
  granularity: Granularity,
) => {
  const reached = lastDay
    ? `the last day with data is ${lastDay}`
    : `there is none since ${firstPendingDay}`;

  return `${reached}. ${adviseEarlierPeriod(addDays(firstPendingDay, -1), granularity)}`;
};

/**
 * Data that is published late.
 */
type LateData = Readonly<{
  /**
   * Name of the data and what it is about, to go in the middle of a sentence.
   */
  name: string;

  /**
   * How late it is published, to start a sentence with.
   */
  delay: string;
}>;

/**
 * Creates the error for a period with none of the data that is published late.
 *
 * @param data - Data asked for.
 * @param query - Period with no data, and size of the points that it cannot cut: the granularity
 * asked for, or the day for the data by hour.
 * @param publication - Point that the publication has reached, absent for a period that is old
 * enough to be published whole.
 * @returns The error, to be thrown.
 */
export const noLateDataError = (
  data: LateData,
  query: Pick<Query, 'period' | 'granularity'>,
  publication: Publication | undefined,
) => {
  const { period, granularity } = query;
  const noData = `There is no ${data.name} from ${period.start} to ${period.end}`;
  const isPending = publication !== undefined && period.start >= publication.firstPendingDay;

  return new Error(
    isPending
      ? `${noData} yet. ${data.delay}, and ${explainPublication(publication, granularity)}`
      : `${noData}. Use other dates.`,
  );
};

/**
 * Creates the error for a query that has no data.
 *
 * @param query - Region and period with no data.
 * @param data - Data asked for.
 * @returns The error, to be thrown.
 */
export const noDataError = (
  query: Pick<Query, 'region' | 'period'>,
  data: 'demand' | 'generation',
) => {
  const { region, period } = query;
  const reason = isCommunity(region)
    ? ' It may not be published yet: autonomous communities are published a few months late.'
    : '';

  return new Error(
    `There is no ${data} data for "${region}" from ${period.start} to ${period.end}.${reason} Use earlier dates.`,
  );
};
