import type { Period } from '../shared/period.schema.ts';
import { getLastYear } from '../shared/periods.ts';
import { requestFinishedDays } from './finished-days.ts';
import { findHighest, toEnergy } from './highest.ts';
import type { Figure } from './highest.ts';
import { noRecordsError } from './no-data.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';
import type { Peaks } from './peaks.schema.ts';
import { hasPowerInsteadOfHour } from './published-peaks.ts';
import { requestDemandDaysOfCanaryIslands, requestPublishedRecords } from './published-records.ts';
import { isInSummer, isInWinter } from './seasons.ts';

const findRecord = (figures: readonly Figure[]) => {
  const record = findHighest(figures);

  if (!record) {
    throw noRecordsError();
  }

  return record;
};

const findRecordAndSeasons = <Peak extends object>(
  figures: readonly Figure[],
  toPeak: (figure: Figure) => Peak,
) => ({
  ...toPeak(findRecord(figures)),
  winter: toPeak(findRecord(figures.filter(isInWinter))),
  summer: toPeak(findRecord(figures.filter(isInSummer))),
});

const toPower = ({ time, value }: Figure) => ({ time, power: value });

const getPowerOrHour = async (
  region: PeaksRegion,
  lastTwoYears: Period,
): Promise<Pick<Peaks, 'power' | 'hour'>> => {
  if (hasPowerInsteadOfHour(region)) {
    const powers = await requestPublishedRecords('power', 'mainland', lastTwoYears);

    return { power: { region: 'mainland', ...findRecordAndSeasons(powers, toPower), unit: 'MW' } };
  }

  const hours = await requestPublishedRecords('hour', region, lastTwoYears);

  return { hour: { region, ...findRecordAndSeasons(hours, toEnergy), unit: 'MWh' } };
};

const requestPublishedDays = async (
  metric: PeakMetric,
  region: PeaksRegion,
  lastTwoYears: Period,
) => {
  if (metric === 'renewable_generation') {
    return requestPublishedRecords('renewable_day', region, lastTwoYears);
  }

  return region === 'canary_islands'
    ? requestDemandDaysOfCanaryIslands(lastTwoYears)
    : requestPublishedRecords('demand_day', region, lastTwoYears);
};

const requestDays = async (
  metric: PeakMetric,
  region: PeaksRegion,
  lastTwoYears: Period,
  today: string,
) => {
  const [published, revised] = await Promise.all([
    requestPublishedDays(metric, region, lastTwoYears),
    requestFinishedDays(metric, region, lastTwoYears, today),
  ]);

  const revisedDays = new Set(revised.map(({ day }) => day));

  return [...published.filter(({ day }) => !revisedDays.has(day)), ...revised];
};

const getDemandRecords = async (
  region: PeaksRegion,
  lastTwoYears: Period,
  today: string,
): Promise<Peaks> => {
  const regionWithDataBefore2011 = region === 'spain' ? 'mainland' : region;

  const [powerOrHour, days] = await Promise.all([
    getPowerOrHour(region, lastTwoYears),
    requestDays('demand', regionWithDataBefore2011, lastTwoYears, today),
  ]);

  return {
    metric: 'demand',
    region,
    basis: 'metered',
    ...powerOrHour,
    day: {
      region: regionWithDataBefore2011,
      ...findRecordAndSeasons(days, toEnergy),
      unit: 'MWh',
    },
  };
};

const getRenewableRecord = async (
  region: PeaksRegion,
  lastTwoYears: Period,
  today: string,
): Promise<Peaks> => {
  const metric = 'renewable_generation';
  const days = await requestDays(metric, region, lastTwoYears, today);

  return { metric, region, day: { region, ...toEnergy(findRecord(days)), unit: 'MWh' } };
};

/**
 * Gets the all-time records of the demand or the renewable generation of a region.
 *
 * @param metric - What the records are the highest values of.
 * @param region - Part of Spain. The records of the demand of `spain` are those of the mainland.
 * @param today - Current day.
 * @returns The records: the power in MW, and the hour and the day in MWh. Those of demand have the
 * records of winter and summer too.
 * @throws {Error} If REData fails or does not give the records.
 */
export const getRecords = async (
  metric: PeakMetric,
  region: PeaksRegion,
  today: string,
): Promise<Peaks> => {
  const lastTwoYears = { start: getLastYear(today).start, end: today };

  return metric === 'demand'
    ? getDemandRecords(region, lastTwoYears, today)
    : getRenewableRecord(region, lastTwoYears, today);
};
