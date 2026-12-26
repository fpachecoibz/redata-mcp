import { dayOf } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, firstDayOf } from '../shared/periods.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Figure } from './highest.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';

/**
 * Where REData publishes the daily figures of a metric.
 */
type Series = Readonly<{
  /**
   * Path of the widget: its category and its name.
   */
  widget: string;

  /**
   * Code of the indicator.
   */
  indicatorId: string;
}>;

const seriesOf: Readonly<Record<PeakMetric, Series>> = {
  demand: { widget: 'demanda/evolucion', indicatorId: '10297' },
  renewable_generation: {
    widget: 'generacion/evolucion-renovable-no-renovable',
    indicatorId: '10299',
  },
};

/**
 * Daily figures of a period.
 */
type Days = Readonly<{
  /**
   * The days that have data, in MWh and in order.
   */
  days: readonly Figure[];

  /**
   * Whether the last day of the period was over at the last update of REData.
   */
  isLastDayWhole: boolean;
}>;

/**
 * Requests the figure of each day of a period up to today. Its last month goes on its own, because
 * REData only gives the last update of the first month of each request.
 *
 * @param metric - What the figures are of.
 * @param region - Part of Spain.
 * @param period - Range of days, which has started.
 * @param today - Current day.
 * @returns The days, and whether the last one is whole.
 * @throws {Error} If REData fails.
 */
export const requestDays = async (
  metric: PeakMetric,
  region: PeaksRegion,
  period: Period,
  today: string,
): Promise<Days> => {
  const { widget, indicatorId } = seriesOf[metric];
  const end = period.end < today ? period.end : today;
  const lastMonth = { start: firstDayOf(end, 'month'), end };
  const earlierMonths = { start: period.start, end: addDays(lastMonth.start, -1) };

  const [earlierIndicators, lastIndicators] = await Promise.all([
    period.start < lastMonth.start
      ? requestIndicatorsInParts(widget, { region, period: earlierMonths, granularity: 'day' })
      : [],
    requestIndicators(widget, { region, period: lastMonth, granularity: 'day' }),
  ]);

  const earlier = earlierIndicators.find(({ id }) => id === indicatorId);
  const last = lastIndicators.find(({ id }) => id === indicatorId);
  const dayOfLastUpdate = last?.lastUpdate ? dayOf(last.lastUpdate) : today;

  return {
    days: [...(earlier?.points ?? []), ...(last?.points ?? [])],
    isLastDayWhole: period.end < dayOfLastUpdate,
  };
};
