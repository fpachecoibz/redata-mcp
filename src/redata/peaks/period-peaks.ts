import type { Period } from '../shared/period.schema.ts';
import { findMissing } from '../shared/periods.ts';
import { findFirstRecentDay } from '../shared/publication.ts';
import { requestDays } from './days.ts';
import { findHighest, toEnergy } from './highest.ts';
import { checkPeriod } from './limits.ts';
import { noPeaksError } from './no-data.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';
import type { Peaks } from './peaks.schema.ts';
import { findRegionWithPeaks, requestHighestPeak } from './published-peaks.ts';

const getHighestPower = async (region: PeaksRegion, period: Period): Promise<Peaks['power']> => {
  if (region !== 'mainland') {
    return undefined;
  }

  const highest = await requestHighestPeak('power', region, period);

  return highest && { region, time: highest.time, power: highest.value, unit: 'MW' };
};

const firstDayWithHoursOutsideMainland = '2016-01-01';

const getHighestHour = async (region: PeaksRegion, period: Period): Promise<Peaks['hour']> => {
  const { start, end } = period;
  const startsBeforeData = region !== 'mainland' && start < firstDayWithHoursOutsideMainland;
  const firstDay = startsBeforeData ? firstDayWithHoursOutsideMainland : start;

  if (end < firstDay) {
    return undefined;
  }

  const highest = await requestHighestPeak('hour', region, { start: firstDay, end });

  return highest && { region, ...toEnergy(highest), unit: 'MWh' };
};

const getPeaksWithinADay = async (
  metric: PeakMetric,
  region: PeaksRegion,
  period: Period,
): Promise<Pick<Peaks, 'basis' | 'power' | 'hour'>> => {
  if (metric !== 'demand') {
    return {};
  }

  const regionWithPeaks = findRegionWithPeaks(region);

  const [power, hour] = await Promise.all([
    getHighestPower(regionWithPeaks, period),
    getHighestHour(regionWithPeaks, period),
  ]);

  return { basis: 'metered', power, hour };
};

/**
 * Gets when the demand, the renewable generation or the emission-free generation of a region was at
 * its highest in a period.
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
  checkPeriod(metric, period, today);

  const [peaksWithinADay, days] = await Promise.all([
    getPeaksWithinADay(metric, region, period),
    requestDays(metric, region, period, today),
  ]);

  const { power, hour } = peaksWithinADay;
  const day = findHighest(days);
  const missing = findMissing(period, 'day', days);
  const firstRecentDay = findFirstRecentDay(today);
  const canStillChange =
    days.some(({ isUnfinished }) => isUnfinished) ||
    missing.some(({ end }) => end >= firstRecentDay);

  if (!power && !hour && !day) {
    throw noPeaksError(metric, region, period, canStillChange);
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
