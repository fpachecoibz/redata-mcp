import { asCall } from '../shared/call.ts';
import type { DemandPublication } from '../shared/demand-publication.ts';
import { checkPeriod } from '../shared/limits.ts';
import {
  addDays,
  findMissing,
  firstDayOf,
  getToday,
  lastDayOf,
  splitByPoint,
} from '../shared/periods.ts';
import type { Point } from '../shared/periods.ts';
import type { Change } from './changes.ts';
import type { DemandChangeGranularity } from './demand-change-granularity.schema.ts';
import type { DemandChangeQuery } from './demand-change-query.ts';
import type { DemandChange } from './demand-change.schema.ts';
import { requestPublishedChanges } from './published-changes.ts';

const firstDay = '2011-01-01';

const describeChange = ({ change, components }: Change) => ({ change, components });

const describeMonth = (month: string, { daysWithData, pendingDays }: DemandPublication) => {
  const isInMonth = (day: string) => firstDayOf(day, 'month') === month;
  const isWhole = !pendingDays.some(isInMonth);

  return {
    isWhole,
    lastDay: isWhole ? lastDayOf(month, 'month') : daysWithData.findLast(isInMonth),
  };
};

const describePoint = (
  change: Change,
  granularity: DemandChangeGranularity,
  publication: DemandPublication,
) => {
  const { isWhole, lastDay } = describeMonth(change.day, publication);
  const isPartial = !isWhole || lastDay !== lastDayOf(change.day, granularity);

  return {
    time: granularity === 'year' ? `${firstDayOf(change.day, 'year')}T00:00:00+01:00` : change.time,
    ...describeChange(change),
    ...(isPartial && { partial: true as const, lastDay }),
  };
};

const findStartOf12Months = (end: string) => {
  const start = new Date(addDays(end, 1));

  start.setUTCFullYear(start.getUTCFullYear() - 1);

  return start.toISOString().slice(0, 10);
};

const describeLast12Months = (change: Change, publication: DemandPublication) => {
  const { isWhole, lastDay } = describeMonth(change.day, publication);
  const end = lastDay ?? lastDayOf(change.day, 'month');

  return {
    period: { start: findStartOf12Months(end), end },
    ...describeChange(change),
    ...(!isWhole && { partial: true as const }),
  };
};

const listMonths = (
  changes: readonly Change[],
  granularity: DemandChangeGranularity,
): readonly Point[] =>
  changes
    .flatMap(({ day }) =>
      splitByPoint({ start: firstDayOf(day, granularity), end: lastDayOf(day, 'month') }, 'month'),
    )
    .map(({ start }) => ({ day: start }));

/**
 * Gets why the electricity demand of a region changed over a period.
 *
 * @param query - Region, period and granularity.
 * @returns The changes on a year earlier, in %, and their causes.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getDemandChange = asCall(async (query: DemandChangeQuery): Promise<DemandChange> => {
  const { region, period, granularity } = query;
  const today = getToday();

  checkPeriod(period, granularity, today, {
    name: 'The change in demand',
    firstDay,
    isDaily: false,
  });

  const { points, last12Months, publication } = await requestPublishedChanges(query, today);

  return {
    region,
    period,
    granularity,
    unit: '%',
    last12Months: describeLast12Months(last12Months, publication),
    points: points.map((change) => describePoint(change, granularity, publication)),
    missing: findMissing(period, 'month', listMonths(points, granularity)),
  };
});
