import { sum } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { requestIndicators } from '../shared/request.ts';
import type { DemandChangeRegion } from './demand-change-region.schema.ts';
import type { DemandChange } from './demand-change.schema.ts';

/**
 * Months that a change covers, the last of which gives it its date.
 */
type Span = 'month' | 'year_to_date' | 'last_12_months';

/**
 * Cause of a change.
 */
type Component = keyof DemandChange['last12Months']['components'];

/**
 * Widget with the changes over some months.
 */
type Widget = Readonly<{
  /**
   * Path of the widget: its category and its name.
   */
  path: string;

  /**
   * Codes of the causes for all of Spain.
   */
  nationalCodes: Readonly<Record<Component, string>>;

  /**
   * Codes of the causes for an electricity system.
   */
  systemCodes: Readonly<Record<Component, string>>;
}>;

const widgets: Readonly<Record<Span, Widget>> = {
  month: {
    path: 'demanda/variacion-componentes',
    nationalCodes: { calendar: '1729', temperature: '1730', underlying: '1731' },
    systemCodes: { calendar: '1570', temperature: '1571', underlying: '1572' },
  },
  year_to_date: {
    path: 'demanda/variacion-componentes-anual',
    nationalCodes: { calendar: '1732', temperature: '1733', underlying: '1734' },
    systemCodes: { calendar: '1573', temperature: '1574', underlying: '1575' },
  },
  last_12_months: {
    path: 'demanda/variacion-componentes-movil',
    nationalCodes: { calendar: '1735', temperature: '1736', underlying: '1737' },
    systemCodes: { calendar: '1576', temperature: '1577', underlying: '1578' },
  },
};

const totalCode = '1';

/**
 * Change in demand up to the end of a month, and its causes.
 */
export type Change = Readonly<{
  /**
   * First day of the last month that the change covers, as YYYY-MM-DD.
   */
  day: string;

  /**
   * Start of that month, in ISO 8601 with the Madrid offset.
   */
  time: string;

  /**
   * Change on the same dates a year earlier, in %.
   */
  change: number;

  /**
   * Causes of the change, in percentage points.
   */
  components: Readonly<Record<Component, number>>;
}>;

/**
 * Requests the changes up to each month of a period.
 *
 * @param span - Months that each change covers.
 * @param region - Part of Spain.
 * @param period - Range of days, of whole months, because the figures of a cut month are wrong.
 * @returns The changes of the months that have the total and all its causes, in order.
 * @throws {Error} If REData fails.
 */
export const requestChanges = async (
  span: Span,
  region: DemandChangeRegion,
  period: Period,
): Promise<readonly Change[]> => {
  const { path, nationalCodes, systemCodes } = widgets[span];
  const codes = region === 'spain' ? nationalCodes : systemCodes;
  const indicators = await requestIndicators(path, { region, period, granularity: 'month' });

  const pointsOf = (code: string) => indicators.find(({ id }) => id === code)?.points ?? [];

  const valuesOf = (code: string) =>
    new Map(pointsOf(code).map(({ day, value }) => [day, sum([value])]));

  const calendarByDay = valuesOf(codes.calendar);
  const temperatureByDay = valuesOf(codes.temperature);
  const underlyingByDay = valuesOf(codes.underlying);

  return pointsOf(totalCode).flatMap(({ day, time, value }) => {
    const calendar = calendarByDay.get(day);
    const temperature = temperatureByDay.get(day);
    const underlying = underlyingByDay.get(day);

    return calendar === undefined || temperature === undefined || underlying === undefined
      ? []
      : [{ day, time, change: sum([value]), components: { calendar, temperature, underlying } }];
  });
};
