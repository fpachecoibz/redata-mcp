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
};

const firstDayOfRenewablesInCeuta = '2023-01-01';

const isBeforeRenewablesInCeuta = (metric: PeakMetric, region: PeaksRegion, { end }: Period) =>
  metric === 'renewable_generation' && region === 'ceuta' && end < firstDayOfRenewablesInCeuta;

/**
 * What is known about the days of a period without any peak.
 */
type DaysWithoutPeak = Readonly<{
  /**
   * Whether some day is published, with a figure of 0.
   */
  arePublished: boolean;

  /**
   * Whether some day may still be published.
   */
  arePending: boolean;
}>;

/**
 * Creates the error for a period without any peak.
 *
 * @param metric - What the peaks are the highest values of.
 * @param region - Part of Spain.
 * @param period - Range of days with no peak.
 * @param days - What is known about its days.
 * @returns The error, to be thrown.
 */
export const noPeaksError = (
  metric: PeakMetric,
  region: PeaksRegion,
  period: Period,
  days: DaysWithoutPeak,
) => {
  const { start, end } = period;
  const noData = `There is no ${names[metric]} data for "${region}" from ${start} to ${end}`;

  if (isBeforeRenewablesInCeuta(metric, region, period)) {
    return new Error(`${noData}. Use other dates: that of "ceuta" starts in 2023.`);
  }

  if (days.arePublished) {
    return new Error(
      `There was no ${names[metric]} in "${region}" on the days published from ${start} to ${end}, so there is no peak. Use another period, or leave "period" out for the all-time record.`,
    );
  }

  if (days.arePending) {
    return new Error(
      `${noData} yet. Each day is published about two days late, and today does not count because it is not over. Use an earlier "start", such as ${firstDayOf(addDays(start, -1), 'month')}.`,
    );
  }

  return new Error(`${noData}. Use other dates.`);
};
