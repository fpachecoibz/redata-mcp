import type { Period } from '../shared/period.schema.ts';
import { addDays, firstDayOf } from '../shared/periods.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';

/**
 * Creates the error for an answer without the all-time records.
 *
 * @returns The error, to be thrown.
 */
export const noRecordsError = () =>
  new Error(
    'The data source (REData) did not give the all-time records. The request is valid: try again in a few minutes, or ask for the peaks of a "period".',
  );

const names: Readonly<Record<PeakMetric, string>> = {
  demand: 'demand',
  renewable_generation: 'renewable generation',
  emission_free_generation: 'emission-free generation',
};

/**
 * Creates the error for a period without any peak.
 *
 * @param metric - What the peaks are the highest values of.
 * @param region - Part of Spain.
 * @param period - Range of days with no peak.
 * @param isPending - Whether some of its days may still be published.
 * @returns The error, to be thrown.
 */
export const noPeaksError = (
  metric: PeakMetric,
  region: PeaksRegion,
  period: Period,
  isPending: boolean,
) => {
  const { start, end } = period;
  const noData = `There is no ${names[metric]} data for "${region}" from ${start} to ${end}`;

  return new Error(
    isPending
      ? `${noData} yet. Use an earlier "start", such as ${firstDayOf(addDays(start, -1), 'month')}.`
      : `${noData}. Use other dates.`,
  );
};
