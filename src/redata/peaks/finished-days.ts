import { requestDemand } from '../shared/demand-points.ts';
import type { Period } from '../shared/period.schema.ts';
import type { Query } from '../shared/query.ts';
import { requestByYear } from '../shared/request-by-year.ts';
import { requestIndicators } from '../shared/request.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';

const requestRenewableGeneration = async (query: Query) => {
  const indicators = await requestIndicators('generacion/evolucion-renovable-no-renovable', query);
  const pointsOf = (indicatorId: string) =>
    indicators.find(({ id }) => id === indicatorId)?.points ?? [];

  const renewable = pointsOf('10299');
  const daysWithRenewable = new Set(renewable.map(({ day }) => day));
  const withoutRenewable = pointsOf('10298')
    .filter(({ day }) => !daysWithRenewable.has(day))
    .map(({ day, time }) => ({ day, time, value: 0 }));

  return [...renewable, ...withoutRenewable].toSorted((a, b) => a.day.localeCompare(b.day));
};

const requestFigures = {
  demand: requestDemand,
  renewable_generation: requestRenewableGeneration,
} as const satisfies Readonly<Record<PeakMetric, unknown>>;

/**
 * Requests the figure of each finished day of a period.
 *
 * @param metric - What the figures are of.
 * @param region - Part of Spain.
 * @param period - Range of days.
 * @param today - Current day, which is left out because it is not over.
 * @returns The days that have data, in MWh and in order.
 * @throws {Error} If REData fails.
 */
export const requestFinishedDays = async (
  metric: PeakMetric,
  region: PeaksRegion,
  period: Period,
  today: string,
) => {
  const days = await requestByYear({ region, period, granularity: 'day' }, requestFigures[metric]);

  return days.filter(({ day }) => day < today);
};
