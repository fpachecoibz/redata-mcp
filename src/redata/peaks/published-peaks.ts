import type { Period } from '../shared/period.schema.ts';
import { getLastYear } from '../shared/periods.ts';
import { requestIndicators, requestIndicatorsOfAnyDay } from '../shared/request.ts';
import { findHighest } from './highest.ts';
import type { Figure } from './highest.ts';
import { noRecordsError } from './no-data.ts';
import type { PeaksGranularity } from './peaks-granularity.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';

/**
 * Kind of peak that REData publishes already found.
 */
type PublishedPeak = 'power' | 'hour' | 'demand_day' | 'renewable_day';

/**
 * Where REData publishes a kind of peak.
 */
type Widget = Readonly<{
  /**
   * Path of the widget: its category and its name.
   */
  path: string;

  /**
   * Codes that its indicators can have, which depend on the region.
   */
  ids: readonly string[];

  /**
   * Region it answers about without geographic parameters.
   */
  defaultRegion: PeaksRegion;
}>;

const widgets: Readonly<Record<PublishedPeak, Widget>> = {
  power: {
    path: 'demanda/potencia-maxima-instantanea',
    ids: ['1606'],
    defaultRegion: 'mainland',
  },
  hour: { path: 'demanda/demanda-maxima-horaria', ids: ['1608'], defaultRegion: 'mainland' },
  demand_day: { path: 'demanda/demanda-maxima-diaria', ids: ['1607'], defaultRegion: 'mainland' },
  renewable_day: {
    path: 'generacion/maxima-renovable',
    ids: ['1823', '1609'],
    defaultRegion: 'spain',
  },
};

const requestIndicatorsOfPeaks = async (
  peak: PublishedPeak,
  region: PeaksRegion,
  period: Period,
  granularity: PeaksGranularity,
) => {
  const { path, ids, defaultRegion } = widgets[peak];
  const scope = region === defaultRegion ? {} : { region };
  const indicators = await requestIndicators(path, { ...scope, period, granularity });

  return indicators.filter(({ id }) => ids.includes(id));
};

/**
 * Finds the region whose peaks REData publishes, for the demand and the emission-free generation,
 * which have none of all of Spain.
 *
 * @param region - Part of Spain asked for.
 * @returns The mainland for Spain, or the same region.
 */
export const findRegionWithPeaks = (region: PeaksRegion) =>
  region === 'spain' ? 'mainland' : region;

/**
 * Requests the peaks that REData publishes for the months or the years of a period.
 *
 * @param peak - Kind of peak.
 * @param region - Part of Spain.
 * @param period - Range of days.
 * @param granularity - Whether to ask for those of each month or of each year.
 * @returns The peaks, in any order. A month or a year can have several, such as those of its winter
 * and its summer, or none.
 * @throws {Error} If REData fails.
 */
export const requestPeaks = async (
  peak: PublishedPeak,
  region: PeaksRegion,
  period: Period,
  granularity: PeaksGranularity,
): Promise<readonly Figure[]> => {
  const indicators = await requestIndicatorsOfPeaks(peak, region, period, granularity);

  return indicators.flatMap(({ points }) => points);
};

/**
 * All-time records of a kind of peak.
 */
export type PublishedRecords = Readonly<{
  /**
   * The higher of the other two.
   */
  highest: Figure;

  /**
   * Record of winter.
   */
  winter: Figure;

  /**
   * Record of summer.
   */
  summer: Figure;
}>;

/**
 * Requests the all-time records that REData publishes, which come with the peaks of any year. It asks
 * for the last two so that there is data even on 1 January.
 *
 * @param peak - Kind of peak.
 * @param region - Part of Spain.
 * @param today - Current day.
 * @returns The records.
 * @throws {Error} If REData fails or does not give them.
 */
export const requestRecords = async (
  peak: PublishedPeak,
  region: PeaksRegion,
  today: string,
): Promise<PublishedRecords> => {
  const lastTwoYears = { start: getLastYear(today).start, end: today };
  const indicators = await requestIndicatorsOfPeaks(peak, region, lastTwoYears, 'year');

  const recordsOfWinter = indicators.flatMap(({ records }) => records.winter);
  const recordsOfSummer = indicators.flatMap(({ records }) => records.summer);

  const highest = findHighest([...recordsOfWinter, ...recordsOfSummer]);
  const winter = findHighest(recordsOfWinter);
  const summer = findHighest(recordsOfSummer);

  if (!highest || !winter || !summer) {
    throw noRecordsError();
  }

  return { highest, winter, summer };
};

const emissionFreeRecordId = '1738';

/**
 * Requests the all-time record of emission-free generation, which REData publishes without those of
 * winter and summer.
 *
 * @param region - Part of Spain, except all of it, which has no record.
 * @param today - Current day.
 * @returns The day of the record and its figure.
 * @throws {Error} If REData fails or does not give it.
 */
export const requestEmissionFreeRecord = async (
  region: Exclude<PeaksRegion, 'spain'>,
  today: string,
): Promise<Figure> => {
  const scope = region === 'mainland' ? {} : { region };

  const indicators = await requestIndicatorsOfAnyDay('generacion/maxima-sin-emisiones-historico', {
    ...scope,
    period: { start: getLastYear(today).start, end: today },
    granularity: 'year',
  });

  const record = indicators.find(({ id }) => id === emissionFreeRecordId)?.points.at(0);

  if (!record) {
    throw noRecordsError();
  }

  return record;
};
