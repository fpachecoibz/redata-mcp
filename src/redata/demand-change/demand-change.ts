import { asCall } from '../shared/call.ts';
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

const firstDayOfReliableMonths = '2012-01-01';

const checkMonthsAreReliable = ({ period, granularity }: DemandChangeQuery) => {
  if (granularity === 'month' && period.start < firstDayOfReliableMonths) {
    throw new Error(
      `The change in demand with granularity "month" starts on ${firstDayOfReliableMonths}. Use that date or a later one as "start", or granularity "year", which starts on ${firstDay}.`,
    );
  }
};

const describeChange = ({ change, components }: Change) => ({ change, components });

const dayOfRevision = 12;

const markIfProvisional = ({ day }: Change, today: string) => {
  const lastDayOfNextMonth = lastDayOf(addDays(lastDayOf(day, 'month'), 1), 'month');

  return today <= addDays(lastDayOfNextMonth, dayOfRevision) && { provisional: true as const };
};

const describePoint = (change: Change, granularity: DemandChangeGranularity, today: string) => {
  const lastDay = lastDayOf(change.day, 'month');
  const isPartial = lastDay < lastDayOf(change.day, granularity);

  return {
    time: granularity === 'year' ? `${firstDayOf(change.day, 'year')}T00:00:00+01:00` : change.time,
    ...describeChange(change),
    ...(isPartial && { partial: true as const, lastDay }),
    ...markIfProvisional(change, today),
  };
};

const describeLast12Months = (change: Change, today: string) => {
  const end = lastDayOf(change.day, 'month');
  const [year, ...monthAndDay] = addDays(end, 1).split('-');

  return {
    period: { start: [Number(year) - 1, ...monthAndDay].join('-'), end },
    ...describeChange(change),
    ...markIfProvisional(change, today),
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
 * @throws {Error} If the period is not supported, nothing is published yet, or REData fails.
 */
export const getDemandChange = asCall(async (query: DemandChangeQuery): Promise<DemandChange> => {
  const { region, period, granularity } = query;
  const today = getToday();

  checkMonthsAreReliable(query);
  checkPeriod(period, granularity, today, {
    name: 'The change in demand',
    firstDay,
    isDaily: false,
  });

  const { points, last12Months } = await requestPublishedChanges(query, today);

  return {
    region,
    period,
    granularity,
    unit: '%',
    last12Months: describeLast12Months(last12Months, today),
    points: points.map((change) => describePoint(change, granularity, today)),
    missing: findMissing(period, 'month', listMonths(points, granularity)),
  };
});
