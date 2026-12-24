import type { Granularity, Period } from './model.ts';

// Days are YYYY-MM-DD strings, which sort by date. `Date` reads them as UTC, so the arithmetic is in
// UTC too, where every day has 24 hours.
const toDay = (date: Date) => date.toISOString().slice(0, 10);

// Swedish writes dates as YYYY-MM-DD.
const madridDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });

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
  const year = new Date(today).getUTCFullYear() - 1;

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
  const date = new Date(day);

  if (granularity === 'month') {
    date.setUTCDate(1);
  } else if (granularity === 'year') {
    date.setUTCMonth(0, 1);
  }

  return toDay(date);
};

/**
 * Gets the last day of the point that a day belongs to.
 *
 * @param day - Any day of the point.
 * @param granularity - Size of the point.
 * @returns The last day, as YYYY-MM-DD.
 */
export const lastDayOf = (day: string, granularity: Granularity) => {
  const date = new Date(day);

  // Day 0 of a month is the last one of the month before.
  if (granularity === 'month') {
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
  } else if (granularity === 'year') {
    date.setUTCMonth(12, 0);
  }

  return toDay(date);
};

const addDays = (day: string, days: number) => {
  const date = new Date(day);

  date.setUTCDate(date.getUTCDate() + days);

  return toDay(date);
};

/**
 * Counts the points of a period.
 *
 * @param period - Range of days to count over.
 * @param granularity - Size of the points.
 * @returns The number of points, with those that the period cuts.
 */
export const countPoints = (period: Period, granularity: Granularity) => {
  const start = new Date(period.start);
  const end = new Date(period.end);
  const years = end.getUTCFullYear() - start.getUTCFullYear();

  if (granularity === 'year') {
    return years + 1;
  }

  if (granularity === 'month') {
    return years * 12 + end.getUTCMonth() - start.getUTCMonth() + 1;
  }

  return (end.getTime() - start.getTime()) / 86_400_000 + 1;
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
