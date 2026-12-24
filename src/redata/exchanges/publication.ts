import type { Granularity } from '../shared/granularity.schema.ts';
import { addDays } from '../shared/periods.ts';
import { requestIndicators } from '../shared/request.ts';

const maxDaysToPublish = 60;

/**
 * Finds the first day whose data may not be published yet.
 *
 * @param today - Current day.
 * @returns The day, as YYYY-MM-DD.
 */
export const findFirstRecentDay = (today: string) => addDays(today, -maxDaysToPublish);

/**
 * Point that the publication of the exchanges has reached.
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
 * Requests how far the exchanges are published, which the points by month and year do not say.
 *
 * @param today - Current day.
 * @returns The point that the publication has reached.
 * @throws {Error} If REData fails.
 */
export const requestPublication = async (today: string): Promise<Publication> => {
  const firstRecentDay = findFirstRecentDay(today);

  const indicators = await requestIndicators('intercambios/frontera-fisicos', {
    period: { start: firstRecentDay, end: today },
    granularity: 'day',
  });

  const lastDay = indicators
    .flatMap(({ points }) => points.map(({ day }) => day))
    .toSorted()
    .at(-1);

  return { lastDay, firstPendingDay: lastDay ? addDays(lastDay, 1) : firstRecentDay };
};

/**
 * Explains how far the exchanges are published, and which dates to use instead.
 *
 * @param publication - Point that the publication has reached.
 * @param granularity - Size of the points asked for.
 * @returns The explanation, to end an error message with.
 */
export const explainPublication = (publication: Publication, granularity: Granularity) => {
  const { lastDay, firstPendingDay } = publication;
  const delay = 'Exchanges are published about two weeks late, and';

  if (!lastDay) {
    return `${delay} there is none since ${firstPendingDay}. Use an earlier "end".`;
  }

  const advice =
    granularity === 'day'
      ? 'Use it or an earlier day as "end".'
      : `Use the ${granularity} of that day or an earlier one.`;

  return `${delay} the last day with data is ${lastDay}. ${advice}`;
};
