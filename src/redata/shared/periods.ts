import type { Granularity } from './granularity.schema.ts';
import type { Period } from './period.schema.ts';

const toUtcDate = (day: string) => new Date(day);

const toDay = (utcDate: Date) => utcDate.toISOString().slice(0, 10);

const utcDayInMilliseconds = 86_400_000;

const localeWithIsoDates = 'sv-SE';

const madridDay = new Intl.DateTimeFormat(localeWithIsoDates, { timeZone: 'Europe/Madrid' });

/**
 * Gets the current day in Madrid.
 *
 * @returns The day, as YYYY-MM-DD.
 */
export const getToday = () => madridDay.format(new Date());

/**
 * Gets the year before the current one.
 *
 * @param today - Current day.
 * @returns The whole year, as a period.
 */
export const getLastYear = (today: string): Period => {
  const year = toUtcDate(today).getUTCFullYear() - 1;

  return { start: `${year}-01-01`, end: `${year}-12-31` };
};

/**
 * Gets the first day of the point that a day belongs to.
 *
 * @param day - Any day of the point.
 * @param granularity - Size of the point.
 * @returns The first day, as YYYY-MM-DD.
 */
export const firstDayOf = (day: string, granularity: Granularity) => {
  const date = toUtcDate(day);

  if (granularity === 'month') {
    date.setUTCDate(1);
  } else if (granularity === 'year') {
    date.setUTCMonth(0, 1);
  }

  return toDay(date);
};

/**
 * Finds the points that several days belong to.
 *
 * @param days - Days, as YYYY-MM-DD and in any order.
 * @param granularity - Size of the points.
 * @returns The first day of each point, in the same format.
 */
export const findPointsWith = (
  days: readonly string[],
  granularity: Granularity,
): ReadonlySet<string> => new Set(days.map((day) => firstDayOf(day, granularity)));

const dayBeforeTheFirst = 0;

/**
 * Gets the last day of the point that a day belongs to.
 *
 * @param day - Any day of the point.
 * @param granularity - Size of the point, which can be a calendar quarter too.
 * @returns The last day, as YYYY-MM-DD.
 */
export const lastDayOf = (day: string, granularity: Granularity | 'quarter') => {
  const date = toUtcDate(day);
  const month = date.getUTCMonth();

  if (granularity === 'month') {
    date.setUTCMonth(month + 1, dayBeforeTheFirst);
  } else if (granularity === 'quarter') {
    date.setUTCMonth(month - (month % 3) + 3, dayBeforeTheFirst);
  } else if (granularity === 'year') {
    date.setUTCMonth(12, dayBeforeTheFirst);
  }

  return toDay(date);
};

/**
 * Gets the day that is a number of days after another.
 *
 * @param day - Day to count from.
 * @param days - Days to add, or to subtract if negative.
 * @returns The day, as YYYY-MM-DD.
 */
export const addDays = (day: string, days: number) => {
  const date = toUtcDate(day);

  date.setUTCDate(date.getUTCDate() + days);

  return toDay(date);
};

/**
 * Finds the first of the 12 months that end on a day.
 *
 * @param end - Last day of the 12 months.
 * @returns The first day, as YYYY-MM-DD.
 */
export const findStartOf12Months = (end: string) => {
  const start = toUtcDate(addDays(end, 1));

  start.setUTCFullYear(start.getUTCFullYear() - 1);

  return toDay(start);
};

/**
 * Takes the points of a period that have started, for the data that REData does not give for a point
 * that is cut, not even for the one in progress.
 *
 * @param period - Range of days, from the first day of a point.
 * @param granularity - Size of the points.
 * @param today - Current day.
 * @returns The range of whole points, with the one in progress up to its last day, or nothing when
 * the period is still to come.
 */
export const takeStartedPoints = (
  period: Period,
  granularity: Granularity,
  today: string,
): Period | undefined => {
  const { start, end } = period;

  return start > today
    ? undefined
    : { start, end: lastDayOf(end < today ? end : today, granularity) };
};

/**
 * Splits a period at the start of each point.
 *
 * @param period - Range of days to split.
 * @param granularity - Size of the points, which can be calendar quarters too.
 * @param lastStart - Last day that a part can start on, the end of the period by default.
 * @returns The parts, in order: one per point, except that the points that start after `lastStart`
 * stay in the last part.
 */
export const splitByPoint = (
  period: Period,
  granularity: Granularity | 'quarter',
  lastStart = period.end,
): readonly Period[] => {
  const { start, end } = period;
  const endOfPoint = lastDayOf(start, granularity);
  const nextStart = addDays(endOfPoint, 1);

  return nextStart > end || nextStart > lastStart
    ? [{ start, end }]
    : [
        { start, end: endOfPoint },
        ...splitByPoint({ start: nextStart, end }, granularity, lastStart),
      ];
};

/**
 * Splits a period into parts of several years.
 *
 * @param period - Range of days to split, from 1 January.
 * @param years - Years of each part.
 * @returns The parts, in order, each from 1 January. The last one can have fewer years.
 */
export const splitByYears = (period: Period, years: number): readonly Period[] => {
  const { start, end } = period;
  const lastYear = Number(start.slice(0, 4)) + years - 1;
  const lastDay = `${lastYear}-12-31`;

  return lastDay >= end
    ? [{ start, end }]
    : [{ start, end: lastDay }, ...splitByYears({ start: addDays(lastDay, 1), end }, years)];
};

/**
 * Tells whether a period has some day of a point.
 *
 * @param period - Range of days to check.
 * @param day - First day of the point.
 * @param granularity - Size of the point.
 * @returns Whether they share a day.
 */
export const overlapsPoint = (period: Period, day: string, granularity: Granularity) =>
  period.start <= lastDayOf(day, granularity) && period.end >= day;

/**
 * Counts the points of a period.
 *
 * @param period - Range of days to count over.
 * @param granularity - Size of the points.
 * @returns The number of points, with those that the period cuts.
 */
export const countPoints = (period: Period, granularity: Granularity) => {
  const start = toUtcDate(period.start);
  const end = toUtcDate(period.end);
  const years = end.getUTCFullYear() - start.getUTCFullYear();

  if (granularity === 'year') {
    return years + 1;
  }

  if (granularity === 'month') {
    return years * 12 + end.getUTCMonth() - start.getUTCMonth() + 1;
  }

  return (end.getTime() - start.getTime()) / utcDayInMilliseconds + 1;
};

/**
 * Point of a series.
 */
export type Point = Readonly<{
  /**
   * First day of the point, as YYYY-MM-DD.
   */
  day: string;
}>;

/**
 * Finds the parts of a period that no point covers.
 *
 * @param period - Range of days to cover.
 * @param granularity - Size of the points.
 * @param points - Points of the period, in order.
 * @returns The parts with no points, in order, with those in a row joined into one.
 */
export const findMissing = (period: Period, granularity: Granularity, points: readonly Point[]) => {
  const missing: Period[] = [];
  let next = period.start;

  for (const { day } of points) {
    if (day > next) {
      missing.push({ start: next, end: addDays(day, -1) });
    }

    next = addDays(lastDayOf(day, granularity), 1);
  }

  if (next <= period.end) {
    missing.push({ start: next, end: period.end });
  }

  return missing;
};
