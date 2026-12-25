import type { Period } from '../shared/period.schema.ts';
import { addDays, splitByPoint } from '../shared/periods.ts';
import { noRecordsError } from './no-data.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';
import { requestPublishedPeaks } from './published-peaks.ts';
import type { PublishedPeak } from './published-peaks.ts';
import { isInSummer, isInWinter } from './seasons.ts';

const maxYearsPerRequest = 5;

const splitByRequest = (period: Period) => {
  const years = splitByPoint(period, 'year');

  return years
    .filter((_, index) => index % maxYearsPerRequest === 0)
    .map(({ start }, index) => ({
      start,
      end: years[(index + 1) * maxYearsPerRequest - 1]?.end ?? period.end,
    }));
};

/**
 * Requests the figures that the all-time record of a region is among.
 *
 * @param peak - Kind of peak.
 * @param region - Part of Spain.
 * @param lastTwoYears - Last year and the current one, so that there is data even on 1 January.
 * @returns The records of winter and summer, and the peaks of both years.
 * @throws {Error} If REData fails or does not give both records.
 */
export const requestPublishedRecords = async (
  peak: PublishedPeak,
  region: PeaksRegion,
  lastTwoYears: Period,
) => {
  const { peaks, records } = await requestPublishedPeaks(peak, region, lastTwoYears, 'year');

  if (!records.some(isInWinter) || !records.some(isInSummer)) {
    throw noRecordsError();
  }

  return [...records, ...peaks];
};

const dayOfFalseRecord = '2006-06-06';

const firstDayWithPeaks = '2016-01-01';

/**
 * Requests the figures that the record of daily demand of the Canary Islands is among, which are the
 * peaks of every year because the record that REData gives for the summer is false.
 *
 * @param lastTwoYears - Last year and the current one.
 * @returns The record of winter, and the peaks of each year.
 * @throws {Error} If REData fails or does not give the records.
 */
export const requestDemandDaysOfCanaryIslands = async (lastTwoYears: Period) => {
  const earlierYears = { start: firstDayWithPeaks, end: addDays(lastTwoYears.start, -1) };

  const [published, ...earlier] = await Promise.all([
    requestPublishedRecords('demand_day', 'canary_islands', lastTwoYears),
    ...splitByRequest(earlierYears).map(async (years) => {
      const { peaks } = await requestPublishedPeaks('demand_day', 'canary_islands', years, 'year');

      return peaks;
    }),
  ]);

  return [...published, ...earlier.flat()].filter(({ day }) => day !== dayOfFalseRecord);
};
