import { isCommunity, widerRegions } from './model.ts';
import type { Granularity, Query } from './model.ts';
import { countPoints, firstDayOf, lastDayOf } from './periods.ts';

/**
 * Checks that the region has data with the granularity.
 *
 * @param query - Region and granularity to check.
 * @throws {Error} If it is a community by day.
 */
export const checkRegion = (query: Query) => {
  const { region, granularity } = query;

  if (isCommunity(region) && granularity === 'day') {
    throw new Error(
      `There is no daily data for autonomous communities such as "${region}". Use granularity "month" or "year", or one of these regions: ${widerRegions.join(', ')}.`,
    );
  }
};

const maxPoints: Readonly<Record<Granularity, number>> = { day: 366, month: 24, year: 5 };

/**
 * Checks that the period fits in one request.
 *
 * @param query - Period and granularity to check.
 * @throws {Error} If the period has too many points.
 */
export const checkLength = (query: Query) => {
  const { period, granularity } = query;
  const points = countPoints(period, granularity);
  const limit = maxPoints[granularity];

  if (points > limit) {
    throw new Error(
      `The period has ${points} ${granularity}s, and the limit with granularity "${granularity}" is ${limit}. Use a shorter period, or split it into several calls.`,
    );
  }
};

// REData does not warn when a period cuts a point: it adds up only the days asked for or, if it is a
// community, leaves the point out.
/**
 * Checks that the period covers whole points.
 *
 * @param query - Region, period and granularity to check.
 * @param today - Current day.
 * @throws {Error} If the period cuts a month or a year.
 */
export const checkWholePoints = (query: Query, today: string) => {
  const { region, period, granularity } = query;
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
