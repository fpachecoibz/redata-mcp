import type { Community } from './community.schema.ts';
import type { Granularity } from './granularity.schema.ts';
import type { Period } from './period.schema.ts';
import { countPoints, firstDayOf, lastDayOf } from './periods.ts';
import type { Query } from './query.ts';
import type { Region } from './region.schema.ts';
import { isCommunity, widerRegions } from './regions.ts';

/**
 * Points that REData can give in one request, by their size.
 */
export const maxPoints: Readonly<Record<Granularity, number>> = { day: 366, month: 24, year: 5 };

/**
 * Days that an answer by hour can have without being too long.
 */
export const maxDaysByHour = 7;

/**
 * Longest period that a query can have.
 */
type Limit = Readonly<{
  /**
   * How many days, months or years it can have.
   */
  max: number;

  /**
   * What is counted.
   */
  size: Granularity;
}>;

/**
 * Finds the longest period that a query can have.
 *
 * @param granularity - Size of each point.
 * @param maxYears - Points it can have by year, those of one request by default.
 * @returns The limit.
 */
export const findLimit = (granularity: Granularity | 'hour', maxYears = maxPoints.year): Limit => {
  if (granularity === 'hour') {
    return { max: maxDaysByHour, size: 'day' };
  }

  return { max: granularity === 'year' ? maxYears : maxPoints[granularity], size: granularity };
};

const isTooLong = (period: Period, { max, size }: Limit) => countPoints(period, size) > max;

/**
 * Advises on the length of a period, to go after another advice.
 *
 * @param period - Range of days that the other advice leads to.
 * @param limit - Longest period that the query can have.
 * @returns The limit when the period is over it, or nothing.
 */
export const adviseLength = (period: Period, limit: Limit) =>
  isTooLong(period, limit) ? `, and ${limit.max} ${limit.size}s at most in each call` : '';

/**
 * Advises on the start of a period that starts before the data.
 *
 * @param period - Range of days asked for.
 * @param firstDay - First day with data, as YYYY-MM-DD.
 * @param limit - Longest period that the query can have.
 * @returns What to use, with the limit when the period is over it even from the first day with data.
 */
export const adviseStart = (period: Period, firstDay: string, limit: Limit) =>
  `Use that date or a later one as "start"${adviseLength({ start: firstDay, end: period.end }, limit)}`;

/**
 * Data that a period is checked against.
 */
type PeriodData = Readonly<{
  /**
   * Name of the data, to start a sentence with.
   */
  name: string;

  /**
   * First day with data, as YYYY-MM-DD.
   */
  firstDay: string;

  /**
   * First day with data by day, in the same format, absent for the data that does not exist by day.
   */
  firstDayByDay?: string | undefined;

  /**
   * Years that a period can have, for the data that takes too long to answer about as many as fit in
   * one request.
   */
  maxYears?: number;
}>;

const findWholePeriodIfCut = (
  period: Period,
  granularity: Granularity,
  today: string,
  firstDay: string,
): Period | undefined => {
  const start = firstDayOf(period.start, granularity);
  const end = lastDayOf(period.end, granularity);
  const endLeavesDataOut = period.end !== end && period.end < today;
  const isCut = period.start !== start || endLeavesDataOut;
  const hasData = end >= firstDay;

  return isCut && hasData ? { start: start < firstDay ? firstDay : start, end } : undefined;
};

const adviseWholePeriod = (wholePeriod: Period, limit: Limit) => {
  const { start, end } = wholePeriod;

  return isTooLong(wholePeriod, limit)
    ? `split ${start} to ${end} into several calls of ${limit.max} ${limit.size}s at most`
    : `use ${start} to ${end}`;
};

const checkWholePointsToAvoidSilentCuts = (
  period: Period,
  granularity: Granularity,
  today: string,
  { firstDay, firstDayByDay, maxYears }: PeriodData,
) => {
  const wholePeriod = findWholePeriodIfCut(period, granularity, today, firstDay);

  if (wholePeriod) {
    const advice = adviseWholePeriod(wholePeriod, findLimit(granularity, maxYears));
    const isAcceptedByDay =
      firstDayByDay !== undefined &&
      period.start >= firstDayByDay &&
      !isTooLong(period, findLimit('day'));
    const alternative = isAcceptedByDay ? ', or granularity "day" for the exact days' : '';

    throw new Error(
      `The period cuts a ${granularity}. With granularity "${granularity}" it must cover whole ${granularity}s: ${advice}${alternative}.`,
    );
  }
};

/**
 * Checks that a period does not start before the data, which REData can answer as if it were down.
 *
 * @param period - Range of days to check.
 * @param granularity - Size of each point.
 * @param data - Data asked for.
 * @throws {Error} If the period starts before the data.
 */
export const checkStartToAvoidFalseOutage = (
  period: Period,
  granularity: Granularity | 'hour',
  data: Pick<PeriodData, 'name' | 'firstDay' | 'maxYears'>,
) => {
  const { name, firstDay, maxYears } = data;

  if (period.start < firstDay) {
    const advice = adviseStart(period, firstDay, findLimit(granularity, maxYears));

    throw new Error(`${name} with granularity "${granularity}" starts on ${firstDay}. ${advice}.`);
  }
};

/**
 * Data that a period is checked against when it is asked for without a granularity.
 */
type UndividedData = Pick<PeriodData, 'name' | 'firstDay'> &
  Readonly<{
    /**
     * Months or years that a period can have, absent when it can have any number.
     */
    max?: number;
  }>;

/**
 * Checks that a period covers whole months or years, for the data that is asked for without a
 * granularity.
 *
 * @param period - Range of days to check.
 * @param size - What the period cannot cut.
 * @param today - Current day.
 * @param data - Data asked for.
 * @throws {Error} If the period cuts a month or a year that is not the current one, unless it ends
 * before the data.
 */
export const checkWholePeriod = (
  period: Period,
  size: 'month' | 'year',
  today: string,
  data: Omit<UndividedData, 'name'>,
) => {
  const { firstDay, max = Infinity } = data;
  const wholePeriod = findWholePeriodIfCut(period, size, today, firstDay);

  if (wholePeriod) {
    const advice = adviseWholePeriod(wholePeriod, { max, size });

    throw new Error(
      `The period cuts a ${size}. It must cover whole ${size}s, except the current one, which can end today: ${advice}.`,
    );
  }
};

/**
 * Checks that REData can answer about the months or years of a period, for the data that is asked for
 * without a granularity.
 *
 * @param period - Range of days to check.
 * @param size - What the period cannot cut.
 * @param today - Current day.
 * @param data - Data asked for.
 * @throws {Error} If the period cuts a month or a year, or starts before the data.
 */
export const checkMonthsOrYears = (
  period: Period,
  size: 'month' | 'year',
  today: string,
  data: UndividedData,
) => {
  const { name, firstDay, max = Infinity } = data;

  checkWholePeriod(period, size, today, data);

  if (period.start < firstDay) {
    throw new Error(
      `${name} starts on ${firstDay}. ${adviseStart(period, firstDay, { max, size })}.`,
    );
  }
};

/**
 * Checks that a period does not have too many points.
 *
 * @param period - Range of days to check.
 * @param granularity - Size of each point.
 * @param maxYears - Points it can have by year, those of one request by default.
 * @throws {Error} If the period is too long.
 */
export const checkLength = (
  period: Period,
  granularity: Granularity,
  maxYears = maxPoints.year,
) => {
  const points = countPoints(period, granularity);
  const { max } = findLimit(granularity, maxYears);

  if (points > max) {
    throw new Error(
      `The period has ${points} ${granularity}s, and the limit with granularity "${granularity}" is ${max}. Use a shorter period, or split it into several calls.`,
    );
  }
};

/**
 * Checks that the answer about a period by hour is not too long.
 *
 * @param period - Range of days to check.
 * @param fitsByDay - Whether it is not too long by day, which by default is up to the points of one
 * request.
 * @throws {Error} If the period is too long.
 */
export const checkDaysByHour = (
  period: Period,
  fitsByDay = !isTooLong(period, findLimit('day')),
) => {
  const days = countPoints(period, 'day');

  if (days > maxDaysByHour) {
    const alternative = fitsByDay ? ' granularity "day",' : '';

    throw new Error(
      `The period has ${days} days, and the limit with granularity "hour" is ${maxDaysByHour}. Use a shorter period,${alternative} or split it into several calls.`,
    );
  }
};

/**
 * Checks that REData can answer about a period.
 *
 * @param period - Range of days to check.
 * @param granularity - Size of each point.
 * @param today - Current day.
 * @param data - Data asked for.
 * @throws {Error} If the period cuts a point, starts before the data or is too long.
 */
export const checkPeriod = (
  period: Period,
  granularity: Granularity,
  today: string,
  data: PeriodData,
) => {
  checkWholePointsToAvoidSilentCuts(period, granularity, today, data);
  checkStartToAvoidFalseOutage(period, granularity, data);
  checkLength(period, granularity, data.maxYears);
};

/**
 * What sets the data of an area apart when a query is checked.
 */
type Series = Readonly<{
  /**
   * Name of the data, to start a sentence with.
   */
  name: string;

  /**
   * First day with data of the autonomous communities.
   */
  communityStart: Readonly<Record<Exclude<Granularity, 'day'>, string>>;
}>;

const checkRegion = ({ region, granularity }: Query) => {
  if (isCommunity(region) && granularity === 'day') {
    throw new Error(
      `There is no daily data for autonomous communities such as "${region}". Use granularity "month" or "year", or one of these regions: ${widerRegions.join(', ')}.`,
    );
  }
};

/**
 * First day with data by month and year of Spain and of each electricity system.
 */
export const firstDayByMonthAndYear: Readonly<Record<Exclude<Region, Community>, string>> = {
  spain: '2007-01-01',
  mainland: '1990-01-01',
  canary_islands: '2006-01-01',
  balearic_islands: '2006-01-01',
  ceuta: '2007-01-01',
  melilla: '2007-01-01',
};

/**
 * First day with data by day of every region that has it.
 */
export const firstDayByDay = '2011-01-01';

/**
 * First day with data of the link between the mainland and the Balearic Islands.
 */
export const firstDayOfBalearicLink = '2011-11-01';

const findFirstDay = ({ region, granularity }: Query, { communityStart }: Series) => {
  if (granularity === 'day') {
    return firstDayByDay;
  }

  return isCommunity(region) ? communityStart[granularity] : firstDayByMonthAndYear[region];
};

/**
 * Checks that REData can answer a query.
 *
 * @param query - Region, period and granularity to check.
 * @param today - Current day.
 * @param series - Data asked for.
 * @throws {Error} If it is a community by day, or the period cuts a point, starts before the data or
 * is too long.
 */
export const checkQuery = (query: Query, today: string, series: Series) => {
  const { region, period, granularity } = query;

  checkRegion(query);
  checkPeriod(period, granularity, today, {
    name: `${series.name} for "${region}"`,
    firstDay: findFirstDay(query, series),
    firstDayByDay: isCommunity(region) ? undefined : firstDayByDay,
  });
};
