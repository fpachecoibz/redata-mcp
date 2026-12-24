import type { Community } from './community.schema.ts';
import type { Granularity } from './granularity.schema.ts';
import { countPoints, firstDayOf, lastDayOf } from './periods.ts';
import type { Query } from './query.ts';
import type { Region } from './region.schema.ts';
import { isCommunity, widerRegions } from './regions.ts';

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

const checkWholePointsToAvoidSilentCuts = (
  { region, period, granularity }: Query,
  today: string,
) => {
  const start = firstDayOf(period.start, granularity);
  const end = lastDayOf(period.end, granularity);
  const endLeavesDataOut = period.end !== end && period.end < today;

  if (period.start !== start || endLeavesDataOut) {
    const alternative = isCommunity(region) ? '' : ', or granularity "day" for the exact days';

    throw new Error(
      `The period cuts a ${granularity}. With granularity "${granularity}" it must cover whole ${granularity}s: use ${start} to ${end}${alternative}.`,
    );
  }
};

const firstDayByMonthAndYear: Readonly<Record<Exclude<Region, Community>, string>> = {
  spain: '2007-01-01',
  mainland: '1990-01-01',
  canary_islands: '2006-01-01',
  balearic_islands: '2006-01-01',
  ceuta: '2007-01-01',
  melilla: '2007-01-01',
};

const findFirstDay = ({ region, granularity }: Query, { communityStart }: Series) => {
  if (granularity === 'day') {
    return '2011-01-01';
  }

  return isCommunity(region) ? communityStart[granularity] : firstDayByMonthAndYear[region];
};

const checkStartToAvoidFalseOutage = (query: Query, series: Series) => {
  const { region, period, granularity } = query;
  const firstDay = findFirstDay(query, series);

  if (period.start < firstDay) {
    throw new Error(
      `${series.name} for "${region}" with granularity "${granularity}" starts on ${firstDay}. Use that date or a later one as "start".`,
    );
  }
};

const maxPoints: Readonly<Record<Granularity, number>> = { day: 366, month: 24, year: 5 };

const checkLength = ({ period, granularity }: Query) => {
  const points = countPoints(period, granularity);
  const limit = maxPoints[granularity];

  if (points > limit) {
    throw new Error(
      `The period has ${points} ${granularity}s, and the limit with granularity "${granularity}" is ${limit}. Use a shorter period, or split it into several calls.`,
    );
  }
};

/**
 * Checks that REData can answer a query with one request.
 *
 * @param query - Region, period and granularity to check.
 * @param today - Current day.
 * @param series - Data asked for.
 * @throws {Error} If it is a community by day, or the period cuts a point, starts before the data or
 * is too long.
 */
export const checkQuery = (query: Query, today: string, series: Series) => {
  checkRegion(query);
  checkWholePointsToAvoidSilentCuts(query, today);
  checkStartToAvoidFalseOutage(query, series);
  checkLength(query);
};
