import type { Period } from '../shared/period.schema.ts';
import { findMissing } from '../shared/periods.ts';
import { findFirstRecentDay } from '../shared/publication.ts';
import { requestFinishedDays } from './finished-days.ts';
import { findHighest, toEnergy } from './highest.ts';
import { checkPeriod } from './limits.ts';
import { noPeaksError } from './no-data.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';
import type { Peaks } from './peaks.schema.ts';
import { hasPowerInsteadOfHour, requestPublishedPeaks } from './published-peaks.ts';

const getHighestPower = async (region: PeaksRegion, period: Period): Promise<Peaks['power']> => {
  const { peaks } = await requestPublishedPeaks('power', region, period, 'month');
  const highest = findHighest(peaks);

  return highest && { region: 'mainland', time: highest.time, power: highest.value, unit: 'MW' };
};

const firstDayWithHours = '2016-01-01';

const getHighestHour = async (region: PeaksRegion, period: Period): Promise<Peaks['hour']> => {
  if (period.start < firstDayWithHours) {
    return undefined;
  }

  const { peaks } = await requestPublishedPeaks('hour', region, period, 'month');
  const highest = findHighest(peaks);

  return highest && { region, ...toEnergy(highest), unit: 'MWh' };
};

const getPeaksWithinADay = async (
  metric: PeakMetric,
  region: PeaksRegion,
  period: Period,
): Promise<Pick<Peaks, 'basis' | 'power' | 'hour'>> => {
  if (metric === 'renewable_generation') {
    return {};
  }

  return hasPowerInsteadOfHour(region)
    ? { basis: 'metered', power: await getHighestPower(region, period) }
    : { basis: 'metered', hour: await getHighestHour(region, period) };
};

/**
 * Gets when the demand or the renewable generation of a region was at its highest in a period.
 *
 * @param metric - What the peaks are the highest values of.
 * @param region - Part of Spain.
 * @param period - Range of days.
 * @param today - Current day.
 * @returns The peaks: the power in MW, and the hour and the day in MWh.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getPeaksOfPeriod = async (
  metric: PeakMetric,
  region: PeaksRegion,
  period: Period,
  today: string,
): Promise<Peaks> => {
  checkPeriod(period, today);

  const [peaksWithinADay, days] = await Promise.all([
    getPeaksWithinADay(metric, region, period),
    requestFinishedDays(metric, region, period, today),
  ]);

  const { power, hour } = peaksWithinADay;
  const day = findHighest(days.filter(({ value }) => value > 0));
  const missing = findMissing(period, 'day', days);
  const firstRecentDay = findFirstRecentDay(today);
  const canStillChange = missing.some(({ end }) => end >= firstRecentDay);

  if (!power && !hour && !day) {
    throw noPeaksError(metric, region, period, {
      arePublished: days.length > 0,
      arePending: canStillChange,
    });
  }

  return {
    metric,
    region,
    period,
    ...peaksWithinADay,
    day: day && { region, ...toEnergy(day), unit: 'MWh' },
    ...(canStillChange && { partial: true }),
    missing,
  };
};
