import { asCall } from '../shared/call.ts';
import type { Period } from '../shared/period.schema.ts';
import { getToday } from '../shared/periods.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';
import type { Peaks } from './peaks.schema.ts';
import { getPeaksOfPeriod } from './period-peaks.ts';
import { getRecords } from './records.ts';

/**
 * Metric, region and period of the peaks to get.
 */
export type PeaksQuery = Readonly<{
  /**
   * What the peaks are the highest values of.
   */
  metric: PeakMetric;

  /**
   * Part of Spain the peaks are about.
   */
  region: PeaksRegion;

  /**
   * Range of days to look for the peaks in, absent for the all-time records.
   */
  period?: Period | undefined;
}>;

/**
 * Gets when the demand, the renewable generation or the emission-free generation of a region was at
 * its highest.
 *
 * @param query - Metric, region and period.
 * @returns The peaks: the power in MW, and the hour and the day in MWh.
 * @throws {Error} If the period is not supported, there is no data, or REData fails.
 */
export const getPeaks = asCall(async (query: PeaksQuery): Promise<Peaks> => {
  const { metric, region, period } = query;
  const today = getToday();

  return period
    ? getPeaksOfPeriod(metric, region, period, today)
    : getRecords(metric, region, today);
});
