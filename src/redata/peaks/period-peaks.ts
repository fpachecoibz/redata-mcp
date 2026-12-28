import { addMadridOffset } from '../shared/hours.ts';
import { ifPublished } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { findMissing, splitByPoint } from '../shared/periods.ts';
import { findFirstRecentDay } from '../shared/publication.ts';
import type { IndicatorInParts } from '../shared/request-in-parts.ts';
import { requestDays } from './days.ts';
import { findHighest, toEnergy, toPower } from './highest.ts';
import type { Figure } from './highest.ts';
import { checkPeriod } from './limits.ts';
import { noPeaksError } from './no-data.ts';
import type { PeaksGranularity } from './peaks-granularity.schema.ts';
import type { Peaks } from './peaks.schema.ts';
import type { PeriodQuery } from './period-query.ts';
import { findRegionWithPeaks, requestPeaks } from './published-peaks.ts';

/**
 * Figures that the peaks of a period, and those of each of its points, are the highest of.
 */
type Figures = Readonly<{
  /**
   * Highest powers of each month or year, in MW.
   */
  powers: readonly Figure[];

  /**
   * Highest hours of each month or year, in MWh.
   */
  hours: readonly Figure[];

  /**
   * Every day with data, in MWh and in order.
   */
  days: IndicatorInParts['points'];

  /**
   * Whether there is any data by day, even if it is only of the rest of the generation.
   */
  hasDailyData: boolean;
}>;

const requestPowers = async ({ metric, region, period, granularity = 'month' }: PeriodQuery) =>
  metric === 'demand' && findRegionWithPeaks(region) === 'mainland'
    ? requestPeaks('power', 'mainland', period, granularity)
    : [];

const firstDayWithHoursOutsideMainland = '2016-01-01';

const requestHours = async ({ metric, region, period, granularity = 'month' }: PeriodQuery) => {
  const { start, end } = period;
  const regionWithPeaks = findRegionWithPeaks(region);

  const startsBeforeData =
    regionWithPeaks !== 'mainland' && start < firstDayWithHoursOutsideMainland;

  const firstDay = startsBeforeData ? firstDayWithHoursOutsideMainland : start;

  return metric === 'demand' && end >= firstDay
    ? requestPeaks('hour', regionWithPeaks, { start: firstDay, end }, granularity)
    : [];
};

const requestFigures = async (query: PeriodQuery, today: string): Promise<Figures> => {
  const { metric, region, period } = query;

  const [powers, hours, { days, hasDailyData }] = await Promise.all([
    requestPowers(query),
    requestHours(query),
    requestDays(metric, region, period, today),
  ]);

  return { powers, hours, days, hasDailyData };
};

const findPeaks = ({ powers, hours, days }: Figures, period: Period, today: string) => {
  const isInPeriod = ({ day }: Figure) => day >= period.start && day <= period.end;
  const daysOfPeriod = days.filter(isInPeriod);
  const missing = findMissing(period, 'day', daysOfPeriod);
  const firstRecentDay = findFirstRecentDay(today);

  return {
    power: ifPublished(findHighest(powers.filter(isInPeriod)), toPower),
    hour: ifPublished(findHighest(hours.filter(isInPeriod)), toEnergy),
    day: ifPublished(findHighest(daysOfPeriod), toEnergy),
    missing,
    canStillChange:
      daysOfPeriod.some(({ isUnfinished }) => isUnfinished) ||
      missing.some(({ end }) => end >= firstRecentDay),
  };
};

const hasSomePeak = ({ power, hour, day }: ReturnType<typeof findPeaks>) =>
  power !== undefined || hour !== undefined || day !== undefined;

const findPeaksOfPoint = (figures: Figures, point: Period, today: string) => {
  const peaks = findPeaks(figures, point, today);
  const { power, hour, day, canStillChange } = peaks;

  return hasSomePeak(peaks)
    ? {
        time: addMadridOffset(`${point.start}T00:00`),
        power,
        hour,
        day,
        ...(canStillChange && { partial: true as const }),
      }
    : undefined;
};

const findPoints = (
  figures: Figures,
  period: Period,
  granularity: PeaksGranularity,
  today: string,
): Peaks['points'] =>
  splitByPoint(period, granularity)
    .map((point) => findPeaksOfPoint(figures, point, today))
    .filter((point) => point !== undefined);

/**
 * Gets when the demand, the renewable generation or the emission-free generation of a region was at
 * its highest in a period, and in each of its months or years.
 *
 * @param query - Metric, region, period and granularity.
 * @param today - Current day.
 * @returns The peaks: the power in MW, and the hour and the day in MWh.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getPeaksOfPeriod = async (query: PeriodQuery, today: string): Promise<Peaks> => {
  const { metric, region, period, granularity } = query;

  checkPeriod(query, today);

  const figures = await requestFigures(query, today);
  const peaks = findPeaks(figures, period, today);
  const { power, hour, day, missing, canStillChange } = peaks;

  if (!hasSomePeak(peaks)) {
    throw noPeaksError(query, canStillChange && !figures.hasDailyData);
  }

  return {
    metric,
    region,
    period,
    ...(granularity && { granularity }),
    ...(metric === 'demand' && { basis: 'metered' }),
    power: power && { region: 'mainland', ...power, unit: 'MW' },
    hour: hour && { region: findRegionWithPeaks(region), ...hour, unit: 'MWh' },
    day: day && { region, ...day, unit: 'MWh' },
    ...(granularity && { points: findPoints(figures, period, granularity, today) }),
    ...(canStillChange && { partial: true }),
    missing,
  };
};
