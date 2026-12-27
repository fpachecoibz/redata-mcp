import type { GridRegion } from '../shared/grid-region.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { takeStartedPoints } from '../shared/periods.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Indicator } from '../shared/request.ts';
import { listPoints, takeByDay } from '../shared/series.ts';
import { causeInTotalSchema } from './cause-in-total.schema.ts';
import { causeOutsideTotalSchema } from './cause-outside-total.schema.ts';
import type { GridPerformanceGranularity } from './grid-performance-granularity.schema.ts';
import type { GridPerformance } from './grid-performance.schema.ts';
import type { UnavailabilityCause } from './unavailability-cause.schema.ts';

/**
 * Region, period and granularity of the performance of the grid to get.
 */
export type GridPerformanceQuery = Readonly<{
  /**
   * Part of Spain where the grid is.
   */
  region: GridRegion;

  /**
   * Range of days the figures cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: GridPerformanceGranularity;
}>;

/**
 * Codes of the indicators that depend on the region and on the size of the points.
 */
type Codes = Readonly<
  Record<UnavailabilityCause, string> & {
    /**
     * Code of the average interruption time.
     */
    averageInterruptionTime: string;

    /**
     * Code of the total unavailability.
     */
    totalUnavailability: string;
  }
>;

const nationalCodes: Readonly<Record<GridPerformanceGranularity, Codes>> = {
  month: {
    averageInterruptionTime: '1758',
    preventive_maintenance: '1760',
    other_scheduled_work: '1761',
    corrective_maintenance: '1762',
    unforeseen_circumstances: '1763',
    force_majeure_or_third_parties: '1764',
    unclassified: '1765',
    totalUnavailability: '1766',
  },
  year: {
    averageInterruptionTime: '1759',
    preventive_maintenance: '1767',
    other_scheduled_work: '1768',
    corrective_maintenance: '1769',
    unforeseen_circumstances: '1770',
    force_majeure_or_third_parties: '1771',
    unclassified: '1772',
    totalUnavailability: '1773',
  },
};

const systemCodes: Readonly<Record<GridPerformanceGranularity, Codes>> = {
  month: {
    averageInterruptionTime: '1615',
    preventive_maintenance: '1617',
    other_scheduled_work: '1618',
    corrective_maintenance: '1619',
    unforeseen_circumstances: '1620',
    force_majeure_or_third_parties: '1621',
    unclassified: '1622',
    totalUnavailability: '1623',
  },
  year: {
    averageInterruptionTime: '1616',
    preventive_maintenance: '1624',
    other_scheduled_work: '1625',
    corrective_maintenance: '1626',
    unforeseen_circumstances: '1627',
    force_majeure_or_third_parties: '1628',
    unclassified: '1629',
    totalUnavailability: '1630',
  },
};

const outagesCode = '1614';

const energyNotSuppliedCode = '1613';

/**
 * Figures of the grid in a month or a year.
 */
export type PerformancePoint = Readonly<Omit<GridPerformance['points'][number], 'partial'>> &
  Readonly<{
    /**
     * First day of the point, as YYYY-MM-DD.
     */
    day: string;
  }>;

const takeUnavailabilityByDay = (indicators: readonly Indicator[], codes: Codes) => {
  const totalByDay = takeByDay(indicators, codes.totalUnavailability);

  const describeCauses = (causes: readonly UnavailabilityCause[], day: string) =>
    Object.fromEntries(
      causes.flatMap((cause) => {
        const figure = takeByDay(indicators, codes[cause]).get(day);

        return figure === undefined ? [] : [[cause, figure] as const];
      }),
    );

  return new Map(
    listPoints(indicators).map(({ day }) => [
      day,
      {
        total: totalByDay.get(day),
        causes: describeCauses(causeInTotalSchema.options, day),
        causesOutsideTotal: describeCauses(causeOutsideTotalSchema.options, day),
      },
    ]),
  );
};

/**
 * Requests how the transmission grid worked over a period.
 *
 * @param query - Region, period and granularity.
 * @param today - Current day.
 * @returns The figures of the points in which something has data, in order.
 * @throws {Error} If REData fails.
 */
export const requestPerformance = async (
  query: GridPerformanceQuery,
  today: string,
): Promise<readonly PerformancePoint[]> => {
  const { region, granularity } = query;
  const codes = (region === 'spain' ? nationalCodes : systemCodes)[granularity];
  const period = takeStartedPoints(query.period, granularity, today);

  if (!period) {
    return [];
  }

  const startedPoints = { region, period, granularity };

  const [outages, energyNotSupplied, interruptionTime, unavailability] = await Promise.all([
    requestIndicators('transporte/numero-cortes', startedPoints),
    requestIndicators('transporte/energia-no-suministrada-ens', startedPoints),
    requestIndicators('transporte/tiempo-interrupcion-medio-tim', startedPoints),
    requestIndicators('transporte/indice-indisponibilidad', startedPoints),
  ]);

  const outagesByDay = takeByDay(outages, outagesCode);
  const energyNotSuppliedByDay = takeByDay(energyNotSupplied, energyNotSuppliedCode);
  const interruptionTimeByDay = takeByDay(interruptionTime, codes.averageInterruptionTime);
  const unavailabilityByDay = takeUnavailabilityByDay(unavailability, codes);

  return listPoints([...outages, ...energyNotSupplied, ...interruptionTime, ...unavailability]).map(
    ({ day, time }) => ({
      day,
      time,
      outages: outagesByDay.get(day),
      energyNotSupplied: energyNotSuppliedByDay.get(day),
      averageInterruptionTime: interruptionTimeByDay.get(day),
      unavailability: unavailabilityByDay.get(day),
    }),
  );
};
