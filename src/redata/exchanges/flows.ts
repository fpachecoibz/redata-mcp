import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Indicator } from '../shared/request.ts';
import type { Country } from './country.schema.ts';
import type { ExchangeKind } from './exchange-kind.schema.ts';

/**
 * Published figure of the electricity exchanged with a country, in a point.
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
 * Codes of the indicators of a border, or of a line that crosses it.
 */
type FlowCodes = Readonly<{
  /**
   * Code of the imports, absent when REData has no indicator for them.
   */
  imports?: string;

  /**
   * Code of the exports.
   */
  exports: string;

  /**
   * Code of the net balance.
   */
  netImports: string;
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
   * Codes of its indicators.
   */
  codes: FlowCodes;
}>;

const physicalCodes = { imports: '10309', exports: '10310' } as const;

const borders: Readonly<Record<ExchangeKind, Readonly<Record<Country, Border>>>> = {
  physical: {
    france: {
      widget: 'intercambios/francia-frontera',
      codes: { ...physicalCodes, netImports: 'Francia' },
    },
    portugal: {
      widget: 'intercambios/portugal-frontera',
      codes: { ...physicalCodes, netImports: 'Portugal' },
    },
    morocco: {
      widget: 'intercambios/marruecos-frontera',
      codes: { ...physicalCodes, netImports: 'Marruecos' },
    },
    andorra: {
      widget: 'intercambios/andorra-frontera',
      codes: { ...physicalCodes, netImports: 'Andorra' },
    },
  },
  scheduled: {
    france: {
      widget: 'intercambios/francia-frontera-programado',
      codes: { imports: '98', exports: '102', netImports: 'Francia' },
    },
    portugal: {
      widget: 'intercambios/portugal-frontera-programado',
      codes: { imports: '99', exports: '103', netImports: 'Portugal' },
    },
    morocco: {
      widget: 'intercambios/marruecos-frontera-programado',
      codes: { imports: '100', exports: '104', netImports: 'Marruecos' },
    },
    andorra: {
      widget: 'intercambios/andorra-frontera-programado',
      codes: { exports: '105', netImports: 'Andorra' },
    },
  },
};

/**
 * Codes of the scheduled imports and exports, which are different for each country.
 */
export const scheduledFlowIds: readonly string[] = Object.values(borders.scheduled).flatMap(
  ({ codes: { imports, exports } }) => (imports ? [imports, exports] : [exports]),
);

/**
 * Takes the exchanges of a border, or of a line that crosses it, from the indicators of a widget.
 *
 * @param indicators - Indicators of the widget.
 * @param country - Country on the other side of the border.
 * @param codes - Codes of the border or the line.
 * @returns The figures that have data: the imports in order, then the exports, and then the balance.
 */
export const takeFlows = (
  indicators: readonly Indicator[],
  country: Country,
  codes: FlowCodes,
): readonly Flow[] => {
  const flowsOf = (direction: Flow['direction']): readonly Flow[] => {
    const points = indicators.find(({ id }) => id === codes[direction])?.points ?? [];

    return points.map(({ day, time, value }) => ({
      country,
      direction,
      day,
      time,
      value: direction === 'exports' ? -value : value,
    }));
  };

  return [...flowsOf('imports'), ...flowsOf('exports'), ...flowsOf('netImports')];
};

/**
 * Requests the electricity exchanged with a country to REData.
 *
 * @param kind - What the figures measure.
 * @param country - Country on the other side of the border.
 * @param period - Range of days to cover.
 * @param granularity - Size of each point.
 * @returns The figures that have data: the imports in order, then the exports, and then the balance.
 * @throws {Error} If REData fails.
 */
export const requestFlows = async (
  kind: ExchangeKind,
  country: Country,
  period: Period,
  granularity: Granularity,
): Promise<readonly Flow[]> => {
  const { widget, codes } = borders[kind][country];

  return takeFlows(await requestIndicators(widget, { period, granularity }), country, codes);
};
