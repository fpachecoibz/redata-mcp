import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Country } from './country.schema.ts';

/**
 * Electricity that crossed a border in one direction, in a point.
 */
export type Flow = Readonly<{
  /**
   * Country on the other side of the border.
   */
  country: Country;

  /**
   * Direction, seen from Spain.
   */
  direction: 'imports' | 'exports';

  /**
   * First day of the point, as YYYY-MM-DD.
   */
  day: string;

  /**
   * Start of the point, in ISO 8601 with the Madrid offset.
   */
  time: string;

  /**
   * Energy, as a positive number.
   */
  value: number;
}>;

const widgets: Readonly<Record<Country, string>> = {
  france: 'intercambios/francia-frontera',
  portugal: 'intercambios/portugal-frontera',
  morocco: 'intercambios/marruecos-frontera',
  andorra: 'intercambios/andorra-frontera',
};

/**
 * Requests the electricity that crossed the border with a country to REData.
 *
 * @param country - Country on the other side of the border.
 * @param period - Range of days to cover.
 * @param granularity - Size of each point.
 * @returns The flows that have data: the imports in order, and then the exports.
 * @throws {Error} If REData fails.
 */
export const requestFlows = async (
  country: Country,
  period: Period,
  granularity: Granularity,
): Promise<readonly Flow[]> => {
  const indicators = await requestIndicators(widgets[country], { period, granularity });

  const pointsOf = (code: string) => indicators.find(({ id }) => id === code)?.points ?? [];

  const imports = pointsOf('10309').map(({ day, time, value }): Flow => ({
    country,
    direction: 'imports',
    day,
    time,
    value,
  }));

  const exports = pointsOf('10310').map(({ day, time, value }): Flow => ({
    country,
    direction: 'exports',
    day,
    time,
    value: -value,
  }));

  return [...imports, ...exports];
};
