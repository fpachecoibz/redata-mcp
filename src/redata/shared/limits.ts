import type { Community } from './community.schema.ts';
import type { Granularity } from './granularity.schema.ts';
import type { Period } from './period.schema.ts';
import { countPoints, firstDayOf, lastDayOf } from './periods.ts';
import type { Query } from './query.ts';
import type { Region } from './region.schema.ts';
import { isCommunity, widerRegions } from './regions.ts';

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
   * Whether the data exists by day.
   */
  isDaily: boolean;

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
): Period | undefined => {
  const start = firstDayOf(period.start, granularity);
  const end = lastDayOf(period.end, granularity);
  const endLeavesDataOut = period.end !== end && period.end < today;

  return period.start !== start || endLeavesDataOut ? { start, end } : undefined;
};

const checkWholePointsToAvoidSilentCuts = (
  period: Period,
  granularity: Granularity,
  today: string,
  { isDaily }: PeriodData,
) => {
  const wholePeriod = findWholePeriodIfCut(period, granularity, today);

  if (wholePeriod) {
    const { start, end } = wholePeriod;
    const alternative = isDaily ? ', or granularity "day" for the exact days' : '';

    throw new Error(
      `The period cuts a ${granularity}. With granularity "${granularity}" it must cover whole ${granularity}s: use ${start} to ${end}${alternative}.`,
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
  data: Pick<PeriodData, 'name' | 'firstDay'>,
) => {
  const { name, firstDay } = data;

  if (period.start < firstDay) {
    throw new Error(
      `${name} with granularity "${granularity}" starts on ${firstDay}. Use that date or a later one as "start".`,
    );
  }
};

/**
 * Checks that a period covers whole months or years, for the data that is asked for without a
 * granularity.
 *
 * @param period - Range of days to check.
 * @param size - What the period cannot cut.
 * @param today - Current day.
 * @throws {Error} If the period cuts a month or a year that is not the current one.
 */
export const checkWholePeriod = (period: Period, size: 'month' | 'year', today: string) => {
  const wholePeriod = findWholePeriodIfCut(period, size, today);

  if (wholePeriod) {
    throw new Error(
      `The period cuts a ${size}. It must cover whole ${size}s, except the current one, which can end today: use ${wholePeriod.start} to ${wholePeriod.end}.`,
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
  data: Pick<PeriodData, 'name' | 'firstDay'>,
) => {
  const { name, firstDay } = data;

  checkWholePeriod(period, size, today);

  if (period.start < firstDay) {
    throw new Error(`${name} starts on ${firstDay}. Use that date or a later one as "start".`);
  }
};

/**
 * Points that REData can give in one request, by their size.
 */
export const maxPoints: Readonly<Record<Granularity, number>> = { day: 366, month: 24, year: 5 };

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
  const limit = granularity === 'year' ? maxYears : maxPoints[granularity];

  if (points > limit) {
    throw new Error(
      `The period has ${points} ${granularity}s, and the limit with granularity "${granularity}" is ${limit}. Use a shorter period, or split it into several calls.`,
    );
  }
};

/**
 * Days that an answer by hour can have without being too long.
 */
export const maxDaysByHour = 7;

/**
 * Checks that the answer about a period by hour is not too long.
 *
 * @param period - Range of days to check.
 * @throws {Error} If the period is too long.
 */
export const checkDaysByHour = (period: Period) => {
  const days = countPoints(period, 'day');

  if (days > maxDaysByHour) {
    throw new Error(
      `The period has ${days} days, and the limit with granularity "hour" is ${maxDaysByHour}. Use a shorter period, granularity "day", or split it into several calls.`,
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
    isDaily: !isCommunity(region),
  });
};
