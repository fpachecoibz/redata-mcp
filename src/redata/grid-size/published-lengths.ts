import type { GridRegion } from '../shared/grid-region.schema.ts';
import { maxPoints } from '../shared/limits.ts';
import { sumIfComplete } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, takeStartedPoints } from '../shared/periods.ts';
import { requestIndicators } from '../shared/request.ts';
import { listPoints, takeByDay } from '../shared/series.ts';
import type { GridSize } from './grid-size.schema.ts';
import { lineVoltageSchema } from './line-voltage.schema.ts';
import type { LineVoltage } from './line-voltage.schema.ts';

/**
 * Region and period of the size of the grid to get.
 */
export type GridSizeQuery = Readonly<{
  /**
   * Part of Spain where the grid is.
   */
  region: GridRegion;

  /**
   * Range of days the lengths cover, of whole years.
   */
  period: Period;
}>;

/**
 * Length of the lines of the grid in a year.
 */
export type LengthPoint = Readonly<Omit<GridSize['points'][number], 'partial'>> &
  Readonly<{
    /**
     * First day of the year, as YYYY-MM-DD.
     */
    day: string;
  }>;

const codes: Readonly<Record<LineVoltage, string>> = {
  '400_kv': '1610',
  '220_kv': '1611',
  up_to_132_kv: '1612',
};

const splitByRequest = ({ start, end }: Period): readonly Period[] => {
  const lastYear = Number(start.slice(0, 4)) + maxPoints.year - 1;
  const lastDay = `${lastYear}-12-31`;

  return lastDay >= end
    ? [{ start, end }]
    : [{ start, end: lastDay }, ...splitByRequest({ start: addDays(lastDay, 1), end })];
};

/**
 * Requests the length of the lines of the transmission grid over a period.
 *
 * @param query - Region and period.
 * @param today - Current day.
 * @returns The lengths of the years with data, in order.
 * @throws {Error} If REData fails.
 */
export const requestLengths = async (
  query: GridSizeQuery,
  today: string,
): Promise<readonly LengthPoint[]> => {
  const { region, period } = query;
  const startedYears = takeStartedPoints(period, 'year', today);
  const parts = startedYears ? splitByRequest(startedYears) : [];

  const indicatorsByPart = await Promise.all(
    parts.map(async (part) =>
      requestIndicators('transporte/kilometros-lineas', {
        region,
        period: part,
        granularity: 'year',
      }),
    ),
  );

  const indicators = indicatorsByPart.flat();

  const lengthsByDay = lineVoltageSchema.options.map((voltage) => ({
    voltage,
    byDay: takeByDay(indicators, codes[voltage]),
  }));

  return listPoints(indicators).map(({ day, time }) => {
    const lengths = lengthsByDay.map(({ voltage, byDay }) => [voltage, byDay.get(day)] as const);

    return {
      day,
      time,
      length: sumIfComplete(lengths.map(([, length]) => length)),
      voltages: Object.fromEntries(lengths.filter(([, length]) => length !== undefined)),
    };
  });
};
