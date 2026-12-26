import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Country } from './country.schema.ts';

/**
 * Published figure of the electricity that crossed a border, in a point.
 */
export type Flow = Readonly<{
  /**
   * Country on the other side of the border.
   */
  country: Country;

  /**
   * Direction, seen from Spain, or the net balance of both.
   */
  direction: 'imports' | 'exports' | 'netImports';

  /**
   * First day of the point, as YYYY-MM-DD.
   */
  day: string;

  /**
   * Start of the point, in ISO 8601 with the Madrid offset.
   */
  time: string;

  /**
   * Energy, as a positive number, except a balance with more exports than imports.
   */
  value: number;
}>;

/**
 * Where REData publishes the exchanges with a country.
 */
type Border = Readonly<{
  /**
   * Path of the widget: its category and its name.
   */
  widget: string;

  /**
   * Code of the indicator of the net balance.
   */
  balanceId: string;
}>;

const borders: Readonly<Record<Country, Border>> = {
  france: { widget: 'intercambios/francia-frontera', balanceId: 'Francia' },
  portugal: { widget: 'intercambios/portugal-frontera', balanceId: 'Portugal' },
  morocco: { widget: 'intercambios/marruecos-frontera', balanceId: 'Marruecos' },
  andorra: { widget: 'intercambios/andorra-frontera', balanceId: 'Andorra' },
};

/**
 * Requests the electricity that crossed the border with a country to REData.
 *
 * @param country - Country on the other side of the border.
 * @param period - Range of days to cover.
 * @param granularity - Size of each point.
 * @returns The figures that have data: the imports in order, then the exports, and then the balance.
 * @throws {Error} If REData fails.
 */
export const requestFlows = async (
  country: Country,
  period: Period,
  granularity: Granularity,
): Promise<readonly Flow[]> => {
  const { widget, balanceId } = borders[country];
  const indicators = await requestIndicators(widget, { period, granularity });

  const flowsOf = (code: string, direction: Flow['direction']): readonly Flow[] => {
    const points = indicators.find(({ id }) => id === code)?.points ?? [];

    return points.map(({ day, time, value }) => ({
      country,
      direction,
      day,
      time,
      value: direction === 'exports' ? -value : value,
    }));
  };

  return [
    ...flowsOf('10309', 'imports'),
    ...flowsOf('10310', 'exports'),
    ...flowsOf(balanceId, 'netImports'),
  ];
};
