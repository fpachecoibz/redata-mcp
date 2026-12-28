import type { Period } from '../shared/period.schema.ts';
import { requestIndicatorsInParts } from '../shared/request-in-parts.ts';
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
  emission_free_generation: {
    widget: 'generacion/evolucion-estructura-generacion-emisiones-asociadas',
    indicatorId: '1',
  },
};

/**
 * Requests the figure of each day of a period up to today.
 *
 * @param metric - What the figures are of.
 * @param region - Part of Spain.
 * @param period - Range of days, which has started.
 * @param today - Current day.
 * @returns The days that have data, in MWh and in order, and whether each one was not over at the
 * last update of REData.
 * @throws {Error} If REData fails.
 */
export const requestDays = async (
  metric: PeakMetric,
  region: PeaksRegion,
  period: Period,
  today: string,
) => {
  const { widget, indicatorId } = seriesOf[metric];

  const indicators = await requestIndicatorsInParts(widget, {
    region,
    period: { start: period.start, end: period.end < today ? period.end : today },
    granularity: 'day',
  });

  return indicators.find(({ id }) => id === indicatorId)?.points ?? [];
};
