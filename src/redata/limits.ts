import { isCommunity, widerRegions } from './model.ts';
import type { Community, Granularity, Query, Region } from './model.ts';
import { countPoints, firstDayOf, lastDayOf } from './periods.ts';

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

// REData does not warn when a period cuts a point: it adds up only the days asked for or, if it is a
// community, leaves the point out.
const checkWholePoints = ({ region, period, granularity }: Query, today: string) => {
  const start = firstDayOf(period.start, granularity);
  const end = lastDayOf(period.end, granularity);

  // An end from today on leaves no data out, because there is none after today.
  if (period.start !== start || (period.end !== end && period.end < today)) {
    const alternative = isCommunity(region) ? '' : ', or granularity "day" for the exact days';

    throw new Error(
      `The period cuts a ${granularity}. With granularity "${granularity}" it must cover whole ${granularity}s: use ${start} to ${end}${alternative}.`,
    );
  }
};

// First day with data by month and by year.
const firstDays: Readonly<Record<Exclude<Region, Community>, string>> = {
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

  return isCommunity(region) ? communityStart[granularity] : firstDays[region];
};

// For any region but Spain, REData answers an earlier start with the same error as when it is down.
// For Spain the error is clear, but this one gives the date to use.
const checkStart = (query: Query, series: Series) => {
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
  checkWholePoints(query, today);
  checkStart(query, series);
  checkLength(query);
};
