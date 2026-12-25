import type { Community } from '../shared/community.schema.ts';
import { requestDemand } from '../shared/demand-points.ts';
import type { Granularity } from '../shared/granularity.schema.ts';
import { sumWithoutRounding } from '../shared/numbers.ts';
import { findMissing, firstDayOf, lastDayOf, splitByPoint } from '../shared/periods.ts';
import type { Point } from '../shared/periods.ts';
import { noLateDataError } from '../shared/publication.ts';
import type { Publication } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import type { Indicator } from '../shared/request.ts';
import { requestPublication } from './publication.ts';

/**
 * Autonomous community, period and granularity of the demand to get.
 */
type CommunityQuery = Omit<Query, 'region'> &
  Readonly<{
    /**
     * Autonomous community that consumed it.
     */
    region: Community;
  }>;

const listPublishedMonths = (
  points: readonly Point[],
  granularity: Granularity,
  firstPendingDay: string,
): readonly Point[] =>
  points
    .flatMap(({ day }) => splitByPoint({ start: day, end: lastDayOf(day, granularity) }, 'month'))
    .filter(({ start }) => start < firstPendingDay)
    .map(({ start }) => ({ day: start }));

const noCommunityDataError = (query: CommunityQuery, publication: Publication | undefined) =>
  noLateDataError(
    {
      name: `demand data for "${query.region}"`,
      delay: 'The demand of autonomous communities is published about six months late',
    },
    query,
    publication,
  );

const checkPublication = async (query: CommunityQuery, today: string) => {
  const publication = await requestPublication(query.region, query.period, today);

  if (publication && query.period.start >= publication.firstPendingDay) {
    throw noCommunityDataError(query, publication);
  }

  return publication;
};

const addUpByYear = (months: Indicator['points']): Indicator['points'] =>
  [...Map.groupBy(months, ({ day }) => firstDayOf(day, 'year'))].map(([day, monthsOfYear]) => ({
    day,
    time: `${day}T00:00:00+01:00`,
    value: sumWithoutRounding(monthsOfYear.map(({ value }) => value)),
  }));

/**
 * Gets the demand of an autonomous community by month or year, only with the months published. It asks
 * for the months in both cases, because those not published yet cannot be taken out of a year.
 *
 * @param query - Autonomous community, period and granularity.
 * @param today - Current day.
 * @returns The points, in MWh, the first day not published yet and the days with no data.
 * @throws {Error} If no month is published, or REData fails.
 */
export const getCommunityDemand = async (query: CommunityQuery, today: string) => {
  const { period, granularity } = query;

  const [publication, months] = await Promise.all([
    checkPublication(query, today),
    requestDemand({ ...query, granularity: 'month' }),
  ]);

  const firstPendingDay = publication?.firstPendingDay ?? today;
  const publishedMonths = months.filter(({ day }) => day < firstPendingDay);

  if (publishedMonths.length === 0) {
    throw noCommunityDataError(query, publication);
  }

  const points = granularity === 'year' ? addUpByYear(publishedMonths) : publishedMonths;

  return {
    points,
    firstPendingDay,
    missing: findMissing(
      period,
      'month',
      listPublishedMonths(points, granularity, firstPendingDay),
    ),
  };
};
