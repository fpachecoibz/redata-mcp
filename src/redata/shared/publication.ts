import type { Granularity } from './granularity.schema.ts';
import { addDays, findMissing, getLastYear } from './periods.ts';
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
  granularity: Granularity | 'hour',
) => {
  if (!lastDay) {
    return `there is none since ${firstPendingDay}. Use an earlier "end".`;
  }

  const advice =
    granularity === 'day' || granularity === 'hour'
      ? 'Use it or an earlier day as "end".'
      : `Use the ${granularity} of that day or an earlier one.`;

  return `the last day with data is ${lastDay}. ${advice}`;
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
 * What the data that is published late is asked for.
 */
type LateQuery = Pick<Query, 'period'> &
  Readonly<{
    /**
     * Size of each point.
     */
    granularity: Granularity | 'hour';
  }>;

/**
 * Creates the error for a period with none of the data that is published late.
 *
 * @param data - Data asked for.
 * @param query - Period with no data, and granularity asked for.
 * @param publication - Point that the publication has reached, absent for a period that is old
 * enough to be published whole.
 * @returns The error, to be thrown.
 */
export const noLateDataError = (
  data: LateData,
  query: LateQuery,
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
 * Finds the first day whose data may not be there yet.
 *
 * @param query - Region, period and granularity of the data.
 * @param today - Current day.
 * @param requestPoints - Requests the points of the same data for another query.
 * @returns The day, as YYYY-MM-DD: the points that reach it are partial.
 * @throws {Error} If REData fails.
 */
export const findPendingDay = async (
  query: Query,
  today: string,
  requestPoints: (query: Query) => Promise<readonly Point[]>,
) => {
  const { region, period, granularity } = query;
  const lastYear = getLastYear(today);
  const coversLastYear = period.start <= lastYear.start && period.end >= lastYear.end;
  const mayAddUpOnlyPublishedMonths =
    isCommunity(region) && granularity === 'year' && coversLastYear;

  if (!mayAddUpOnlyPublishedMonths) {
    return today;
  }

  const publishedMonths = await requestPoints({ region, period: lastYear, granularity: 'month' });
  const [unpublished] = findMissing(lastYear, 'month', publishedMonths);

  return unpublished?.start ?? today;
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
