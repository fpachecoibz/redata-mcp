import { addDays, firstDayOf } from '../shared/periods.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeriodQuery } from './period-query.ts';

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
 * @param query - Metric, region, granularity and period, which has no peak.
 * @param isPending - Whether some of its days may still be published.
 * @returns The error, to be thrown.
 */
export const noPeaksError = (query: PeriodQuery, isPending: boolean) => {
  const { metric, region, period, granularity = 'month' } = query;
  const { start, end } = period;
  const noData = `There is no ${names[metric]} data for "${region}" from ${start} to ${end}`;
  const earlierStart = firstDayOf(addDays(start, -1), granularity);

  return new Error(
    isPending
      ? `${noData} yet. Use an earlier "start", such as ${earlierStart}.`
      : `${noData}. Use other dates.`,
  );
};
