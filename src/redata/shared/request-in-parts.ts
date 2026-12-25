import { sumWithoutRounding } from './numbers.ts';
import { countPoints, getToday, splitByPoint } from './periods.ts';
import type { Query } from './query.ts';
import { requestIndicators } from './request.ts';
import type { Indicator } from './request.ts';

const maxMonthsFasterByQuarter = 24;

/**
 * What a widget is asked for, without a region for the widgets that have only one.
 */
type QueryInParts = Omit<Query, 'region'> & Partial<Pick<Query, 'region'>>;

const isFasterByQuarter = ({ region, period }: QueryInParts) =>
  (region === undefined || region === 'spain' || region === 'mainland') &&
  countPoints(period, 'month') <= maxMonthsFasterByQuarter;

const addUpPartsOfAPoint = (points: Indicator['points']): Indicator['points'] =>
  [...Map.groupBy(points, ({ time }) => time).values()].flatMap((parts) =>
    parts.slice(0, 1).map(({ day, time }) => ({
      day,
      time,
      value: sumWithoutRounding(parts.map(({ value }) => value)),
    })),
  );

const joinParts = (indicators: readonly Indicator[]): readonly Indicator[] =>
  [...Map.groupBy(indicators, ({ id }) => id).values()].flatMap((parts) =>
    parts.slice(0, 1).map(({ id, lastUpdate, records }) => ({
      id,
      lastUpdate,
      points: addUpPartsOfAPoint(parts.flatMap(({ points }) => points)),
      records,
    })),
  );

/**
 * Requests a widget that takes seconds to answer about a year, in several requests at the same time:
 * one per calendar quarter or year, whichever is faster for the region and the length of the period,
 * except for those that start after today, which have no data yet.
 *
 * @param widget - Path of the widget: its category and its name.
 * @param query - Region, if the widget has several, period and granularity of the data.
 * @param lastStart - Last day that a request can start on, which leaves the days after it in the last
 * one. The end of the period by default.
 * @returns The indicators of the widget that have data, the same as with a single request.
 * @throws {Error} If REData fails in any of the requests.
 */
export const requestIndicatorsInParts = async (
  widget: string,
  query: QueryInParts,
  lastStart = query.period.end,
): Promise<readonly Indicator[]> => {
  const { period } = query;
  const today = getToday();
  const size = isFasterByQuarter(query) ? 'quarter' : 'year';
  const parts = splitByPoint(period, size, lastStart).filter(({ start }) => start <= today);

  const indicatorsByPart = await Promise.all(
    parts.map(async (part) => requestIndicators(widget, { ...query, period: part })),
  );

  return joinParts(indicatorsByPart.flat());
};
