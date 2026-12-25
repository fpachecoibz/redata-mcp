import type { Period } from '../shared/period.schema.ts';
import { requestIndicators } from '../shared/request.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';

/**
 * Kind of peak that REData publishes already found.
 */
export type PublishedPeak = 'power' | 'hour' | 'demand_day' | 'renewable_day';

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

/**
 * Tells whether a region has the highest power, which is only that of the mainland, instead of the
 * highest hour, which REData gives wrong for the mainland since November 2024.
 *
 * @param region - Part of Spain.
 * @returns Whether it has the power.
 */
export const hasPowerInsteadOfHour = (region: PeaksRegion) =>
  region === 'spain' || region === 'mainland';

/**
 * Requests the peaks that REData publishes.
 *
 * @param peak - Kind of peak.
 * @param region - Part of Spain.
 * @param period - Range of days.
 * @param granularity - `month` for the peak of each month, or `year` for those of the winter and the
 * summer of each year.
 * @returns The peaks of the period, which can be two in the same month, and the all-time records of
 * winter and summer.
 * @throws {Error} If REData fails.
 */
export const requestPublishedPeaks = async (
  peak: PublishedPeak,
  region: PeaksRegion,
  period: Period,
  granularity: 'month' | 'year',
) => {
  const { path, ids, defaultRegion } = widgets[peak];
  const scope = region === defaultRegion ? {} : { region };
  const indicators = await requestIndicators(path, { ...scope, period, granularity });
  const found = indicators.filter(({ id }) => ids.includes(id));

  return {
    peaks: found.flatMap(({ points }) => points),
    records: found.flatMap(({ records }) => records),
  };
};
