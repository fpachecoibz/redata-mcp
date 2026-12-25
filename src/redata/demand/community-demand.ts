import type { Community } from '../shared/community.schema.ts';
import { requestDemand } from '../shared/demand-points.ts';
import type { Granularity } from '../shared/granularity.schema.ts';
import { addDays, findMissing, lastDayOf, splitByPoint } from '../shared/periods.ts';
import type { Point } from '../shared/periods.ts';
import { noLateDataError } from '../shared/publication.ts';
import type { Publication } from '../shared/publication.ts';
import type { Query } from '../shared/query.ts';
import { requestByYear } from '../shared/request-by-year.ts';
import { startDeadline } from '../shared/request.ts';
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

/**
 * Gets the demand of an autonomous community by month or year, only with the months published.
 *
 * @param query - Autonomous community, period and granularity.
 * @param today - Current day.
 * @returns The points, in MWh, the first day not published yet and the days with no data.
 * @throws {Error} If no month is published, or REData fails.
 */
export const getCommunityDemand = async (query: CommunityQuery, today: string) => {
  const { region, period, granularity } = query;
  const deadline = startDeadline();
  const publication = await requestPublication(region, period, today, deadline);
  const firstPendingDay = publication?.firstPendingDay ?? today;

  if (period.start >= firstPendingDay) {
    throw noCommunityDataError(query, publication);
  }

  const lastPublishedDay = addDays(firstPendingDay, -1);
  const end = period.end < lastPublishedDay ? period.end : lastPublishedDay;

  const points = await requestByYear(
    { ...query, period: { start: period.start, end } },
    async (yearQuery) => requestDemand(yearQuery, deadline),
  );

  if (points.length === 0) {
    throw noCommunityDataError(query, publication);
  }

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
