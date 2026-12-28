import type { Period } from '../shared/period.schema.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksGranularity } from './peaks-granularity.schema.ts';
import type { PeaksRegion } from './peaks-region.schema.ts';

/**
 * What the peaks of a period are asked for.
 */
export type PeriodQuery = Readonly<{
  /**
   * What the peaks are the highest values of.
   */
  metric: PeakMetric;

  /**
   * Part of Spain the peaks are about.
   */
  region: PeaksRegion;

  /**
   * Range of days to look for the peaks in.
   */
  period: Period;

  /**
   * Size of the points to give the peaks of too, absent for only those of the whole period.
   */
  granularity: PeaksGranularity | undefined;
}>;
