import type { Period } from '../shared/period.schema.ts';
import { addDays, firstDayOf, splitByPoint } from '../shared/periods.ts';
import { findLastFinishedDay } from '../shared/publication.ts';
import { requestChanges } from './changes.ts';
import type { Change } from './changes.ts';
import type { DemandChangeGranularity } from './demand-change-granularity.schema.ts';
import type { DemandChangeQuery } from './demand-change-query.ts';
import { noChangeError, requestLastPublishedDay } from './publication.ts';

const findMonthsToAskFor = ({ start, end }: Period, lastFinishedDay: string): Period => {
  const lastMonth = firstDayOf(end, 'month');
  const monthBefore = firstDayOf(addDays(lastMonth, -1), 'month');
  const firstMonth = end === lastFinishedDay ? monthBefore : lastMonth;

  return { start: firstMonth < start ? start : firstMonth, end };
};

const requestChangesOfPoints = async (
  { region, granularity }: DemandChangeQuery,
  finishedPeriod: Period,
  lastFinishedDay: string,
) => {
  if (granularity === 'month') {
    return requestChanges('month', region, finishedPeriod);
  }

  const changesByYear = await Promise.all(
    splitByPoint(finishedPeriod, 'year').map(async (year) =>
      requestChanges('year_to_date', region, findMonthsToAskFor(year, lastFinishedDay)),
    ),
  );

  return changesByYear.flat();
};

const keepLastOfEachPoint = (changes: readonly Change[], granularity: DemandChangeGranularity) =>
  [...Map.groupBy(changes, ({ day }) => firstDayOf(day, granularity)).values()].flatMap((months) =>
    months.slice(-1),
  );

/**
 * Requests the changes in demand of a period that are published.
 *
 * @param query - Region, period and granularity.
 * @param today - Current day.
 * @returns The change of each point, up to its last month published, and the change over the 12
 * months up to the last one published of the period.
 * @throws {Error} If nothing is published, or REData fails.
 */
export const requestPublishedChanges = async (query: DemandChangeQuery, today: string) => {
  const { region, period, granularity } = query;
  const lastFinishedDay = findLastFinishedDay(today);

  if (period.start > lastFinishedDay) {
    throw noChangeError(query, await requestLastPublishedDay(query, today), today);
  }

  const finishedPeriod = {
    start: period.start,
    end: period.end < lastFinishedDay ? period.end : lastFinishedDay,
  };

  const [lastPublishedDay, changesOfPoints, changesOf12Months] = await Promise.all([
    requestLastPublishedDay(query, today),
    requestChangesOfPoints(query, finishedPeriod, lastFinishedDay),
    requestChanges('last_12_months', region, findMonthsToAskFor(finishedPeriod, lastFinishedDay)),
  ]);

  const isPublished = ({ day }: Change) => day <= lastPublishedDay;
  const points = keepLastOfEachPoint(changesOfPoints.filter(isPublished), granularity);
  const last12Months = changesOf12Months.findLast(isPublished);

  if (points.length === 0 || !last12Months) {
    throw noChangeError(query, lastPublishedDay, today);
  }

  return { points, last12Months };
};
