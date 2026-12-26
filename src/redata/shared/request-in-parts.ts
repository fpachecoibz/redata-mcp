import { dayOf } from './hours.ts';
import { sumWithoutRounding } from './numbers.ts';
import type { Period } from './period.schema.ts';
import { addDays, countPoints, firstDayOf, getToday, splitByPoint } from './periods.ts';
import { findFirstUnfinishedDay } from './publication.ts';
import type { Query } from './query.ts';
import { requestIndicators } from './request.ts';
import type { Indicator } from './request.ts';

/**
 * What a widget is asked for, without a region for the widgets that have only one.
 */
type QueryInParts = Readonly<{
  /**
   * Part of Spain the data is about.
   */
  region?: Query['region'];

  /**
   * Range of days the data covers.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: Query['granularity'] | 'hour';
}>;

/**
 * Series of values of a widget, once its parts are joined.
 */
export type IndicatorInParts = Readonly<{
  /**
   * Code of the indicator.
   */
  id: string;

  /**
   * Values over time, in order.
   */
  points: ReadonlyArray<
    Indicator['points'][number] &
      Readonly<{
        /**
         * Whether it is of a day that was not over at the last update of REData, which only the
         * points by hour or by day tell.
         */
        isUnfinished: boolean;
      }>
  >;
}>;

const maxMonthsFasterByQuarter = 24;

const isFasterByQuarter = ({ region, period }: QueryInParts) =>
  (region === undefined || region === 'spain' || region === 'mainland') &&
  countPoints(period, 'month') <= maxMonthsFasterByQuarter;

const isByHourOrDay = ({ granularity }: QueryInParts) =>
  granularity === 'hour' || granularity === 'day';

const planParts = (query: QueryInParts, lastStart: string, today: string): readonly Period[] => {
  const { start, end } = query.period;
  const size = isFasterByQuarter(query) ? 'quarter' : 'year';
  const firstUnfinishedMonth = firstDayOf(findFirstUnfinishedDay(today), 'month');

  if (!isByHourOrDay(query) || end < firstUnfinishedMonth || lastStart < firstUnfinishedMonth) {
    return splitByPoint(query.period, size, lastStart);
  }

  if (start >= firstUnfinishedMonth) {
    return splitByPoint(query.period, 'month');
  }

  return [
    ...splitByPoint({ start, end: addDays(firstUnfinishedMonth, -1) }, size),
    ...splitByPoint({ start: firstUnfinishedMonth, end }, 'month'),
  ];
};

const requestPart = async (
  widget: string,
  query: QueryInParts,
  today: string,
): Promise<readonly IndicatorInParts[]> => {
  const indicators = await requestIndicators(widget, query);
  const isUpdateOfAllItsDays = isByHourOrDay(query) && countPoints(query.period, 'month') === 1;

  return indicators.map(({ id, lastUpdate, points }) => {
    const dayOfLastUpdate = lastUpdate ? dayOf(lastUpdate) : today;

    return {
      id,
      points: points.map(({ day, time, value }) => ({
        day,
        time,
        value,
        isUnfinished: isUpdateOfAllItsDays && day >= dayOfLastUpdate,
      })),
    };
  });
};

const addUpPartsOfAPoint = (points: IndicatorInParts['points']): IndicatorInParts['points'] =>
  [...Map.groupBy(points, ({ time }) => time).values()].flatMap((parts) =>
    parts.slice(0, 1).map(({ day, time, isUnfinished }) => ({
      day,
      time,
      value: sumWithoutRounding(parts.map(({ value }) => value)),
      isUnfinished,
    })),
  );

const joinParts = (indicators: readonly IndicatorInParts[]): readonly IndicatorInParts[] =>
  [...Map.groupBy(indicators, ({ id }) => id)].map(([id, parts]) => ({
    id,
    points: addUpPartsOfAPoint(parts.flatMap(({ points }) => points)),
  }));

/**
 * Requests a widget that takes seconds to answer about a year, in several requests at the same time:
 * one per calendar quarter or year, whichever is faster for the region and the length of the period,
 * except for those that start after today, which have no data yet. By hour or by day, the months that
 * may not be published whole yet go on their own, because REData only gives the last update of the
 * first month of each request.
 *
 * @param widget - Path of the widget: its category and its name.
 * @param query - Region, if the widget has several, period and granularity of the data.
 * @param lastStart - Last day that a request can start on, which leaves the days after it in the last
 * one. The end of the period by default. An earlier one can leave unfinished days without telling.
 * @returns The indicators of the widget that have data, the same as with a single request.
 * @throws {Error} If REData fails in any of the requests.
 */
export const requestIndicatorsInParts = async (
  widget: string,
  query: QueryInParts,
  lastStart = query.period.end,
): Promise<readonly IndicatorInParts[]> => {
  const today = getToday();
  const parts = planParts(query, lastStart, today).filter(({ start }) => start <= today);

  const indicatorsByPart = await Promise.all(
    parts.map(async (part) => requestPart(widget, { ...query, period: part }, today)),
  );

  return joinParts(indicatorsByPart.flat());
};
