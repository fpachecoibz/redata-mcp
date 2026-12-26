import { requestDemandPublication } from '../shared/demand-publication.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, firstDayOf, splitByPoint } from '../shared/periods.ts';
import { requestChanges } from './changes.ts';
import type { Change } from './changes.ts';
import type { DemandChangeGranularity } from './demand-change-granularity.schema.ts';
import type { DemandChangeQuery } from './demand-change-query.ts';

const takeLastTwoMonths = ({ start, end }: Period): Period => {
  const monthBefore = firstDayOf(addDays(firstDayOf(end, 'month'), -1), 'month');

  return { start: monthBefore < start ? start : monthBefore, end };
};

const requestChangesOfPoints = async ({ region, period, granularity }: DemandChangeQuery) => {
  if (granularity === 'month') {
    return requestChanges('month', region, period);
  }

  const changesByYear = await Promise.all(
    splitByPoint(period, 'year').map(async (year) =>
      requestChanges('year_to_date', region, takeLastTwoMonths(year)),
    ),
  );

  return changesByYear.flat();
};

const keepLastOfEachPoint = (changes: readonly Change[], granularity: DemandChangeGranularity) =>
  [...Map.groupBy(changes, ({ day }) => firstDayOf(day, granularity)).values()].flatMap((months) =>
    months.slice(-1),
  );

const noChangeError = ({ region, period }: DemandChangeQuery) =>
  new Error(
    `There is no data on the change in demand of "${region}" from ${period.start} to ${period.end}. It is published about two days late. Use earlier dates.`,
  );

/**
 * Requests the changes in demand of a period.
 *
 * @param query - Region, period and granularity.
 * @param today - Current day.
 * @returns The change of each point, up to its last month with data, the change over the 12 months
 * up to the last one with data of the period, and how far the demand they compare is published.
 * @throws {Error} If there is no data, or REData fails.
 */
export const requestPublishedChanges = async (query: DemandChangeQuery, today: string) => {
  const { region, period, granularity } = query;

  if (period.start > today) {
    throw noChangeError(query);
  }

  const periodUntilToday = {
    start: period.start,
    end: period.end < today ? period.end : today,
  };

  const [publication, changesOfPoints, changesOf12Months] = await Promise.all([
    requestDemandPublication(region, period, today),
    requestChangesOfPoints({ ...query, period: periodUntilToday }),
    requestChanges('last_12_months', region, takeLastTwoMonths(periodUntilToday)),
  ]);

  const points = keepLastOfEachPoint(changesOfPoints, granularity);
  const last12Months = changesOf12Months.at(-1);

  if (points.length === 0 || !last12Months) {
    throw noChangeError(query);
  }

  return { points, last12Months, publication };
};
