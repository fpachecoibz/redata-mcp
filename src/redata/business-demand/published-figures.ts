import { maxPoints } from '../shared/limits.ts';
import { sumPublished } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import {
  addDays,
  firstDayOf,
  lastDayOf,
  splitByYears,
  takeStartedPoints,
} from '../shared/periods.ts';
import { requestIndicators } from '../shared/request.ts';
import { listPoints, takeByDay, takeLastMonthOfEachPoint } from '../shared/series.ts';
import type { BusinessDemandGranularity } from './business-demand-granularity.schema.ts';
import type { Sectors } from './business-demand.schema.ts';

/**
 * Period and granularity of the demand of businesses to get.
 */
export type BusinessDemandQuery = Readonly<{
  /**
   * Range of days the figures cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: BusinessDemandGranularity;
}>;

/**
 * Months that a figure covers, the last of which gives it its date.
 */
type Span = 'month' | 'year_to_date' | 'last_12_months';

/**
 * Group of businesses by their activity, or all of them.
 */
type Sector = keyof Sectors;

/**
 * Where REData publishes the figures of a sector.
 */
type Series = Readonly<{
  /**
   * Path of the widget with the figures of each month, which starts that of the other spans too.
   */
  widget: string;

  /**
   * Code of the index.
   */
  index: string;

  /**
   * Code of the index without the effect of the calendar and the temperature.
   */
  underlyingIndex: string;
}>;

const seriesOf: Readonly<Record<Sector, Series>> = {
  all: { widget: 'demanda/ire-general', index: '1596', underlyingIndex: '1599' },
  industry: { widget: 'demanda/ire-industria', index: '1597', underlyingIndex: '1600' },
  services: { widget: 'demanda/ire-servicios', index: '1598', underlyingIndex: '1601' },
  other: { widget: 'demanda/ire-otras', index: '1602', underlyingIndex: '1603' },
};

const widgetEndings: Readonly<Record<Span, string>> = {
  month: '',
  year_to_date: '-anual',
  last_12_months: '-movil',
};

const changeCodeOf = (indexCode: string) => `${indexCode}-lpd`;

/**
 * Figures of every sector up to the end of a month.
 */
export type SectorFigures = Readonly<{
  /**
   * First day of the last month that the figures cover, as YYYY-MM-DD.
   */
  day: string;

  /**
   * The figures, without those that are not published.
   */
  sectors: Sectors;
}>;

/**
 * Requests the figures of every sector up to each month of several periods.
 *
 * @param span - Months that each figure covers.
 * @param periods - Ranges of up to 24 whole months, with a request each per sector. They start on 1
 * January except by month, because from a month in summer time REData leaves it out and compares the
 * others with another month.
 * @returns The figures of the months in which some sector has data, in order.
 * @throws {Error} If REData fails.
 */
const requestFigures = async (
  span: Span,
  periods: readonly Period[],
): Promise<readonly SectorFigures[]> => {
  const answers = await Promise.all(
    periods.flatMap((period) =>
      Object.values(seriesOf).map(async ({ widget }) =>
        requestIndicators(`${widget}${widgetEndings[span]}`, { period, granularity: 'month' }),
      ),
    ),
  );

  const indicators = answers.flat();

  const describeIndex = (code: string, day: string) => ({
    index: sumPublished([takeByDay(indicators, code).get(day)]),
    change: sumPublished([takeByDay(indicators, changeCodeOf(code)).get(day)]),
  });

  const describeSector = (sector: Sector, day: string) => {
    const { index, underlyingIndex } = seriesOf[sector];

    return { ...describeIndex(index, day), underlying: describeIndex(underlyingIndex, day) };
  };

  return listPoints(indicators).map(({ day }) => ({
    day,
    sectors: {
      all: describeSector('all', day),
      industry: describeSector('industry', day),
      services: describeSector('services', day),
      other: describeSector('other', day),
    },
  }));
};

const maxYearsPerRequest = maxPoints.month / 12;

/**
 * Requests the figures of each point of a period.
 *
 * @param query - Period, of whole points up to the one in progress, and granularity.
 * @param today - Current day.
 * @returns The figures of the points with data, in order, each up to its last month with data.
 * @throws {Error} If REData fails.
 */
export const requestFiguresOfPoints = async (
  query: BusinessDemandQuery,
  today: string,
): Promise<readonly SectorFigures[]> => {
  const { period, granularity } = query;
  const startedMonths = takeStartedPoints(period, 'month', today);

  if (!startedMonths) {
    return [];
  }

  if (granularity === 'month') {
    return requestFigures('month', [startedMonths]);
  }

  const months = await requestFigures(
    'year_to_date',
    splitByYears(startedMonths, maxYearsPerRequest),
  );

  return takeLastMonthOfEachPoint(months, granularity);
};

const firstDayOfLast12Months = '2012-01-01';

const planLast12Months = (period: Period, today: string): readonly Period[] => {
  const end = lastDayOf(period.end < today ? period.end : today, 'month');
  const yearBefore = firstDayOf(addDays(firstDayOf(end, 'year'), -1), 'year');
  const start = yearBefore < firstDayOfLast12Months ? firstDayOfLast12Months : yearBefore;

  return start < end ? [{ start, end }] : [];
};

/**
 * Requests the figures of the 12 months up to each of the last months of a period.
 *
 * @param period - Range of days asked for, even if it is still to come.
 * @param today - Current day.
 * @returns The figures of the months with data, in order, since at least a year before the last one
 * that has started. None for a period that ends before they start.
 * @throws {Error} If REData fails.
 */
export const requestFiguresOfLast12Months = async (period: Period, today: string) =>
  requestFigures('last_12_months', planLast12Months(period, today));
