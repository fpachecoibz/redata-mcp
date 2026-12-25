import type { Period } from '../shared/period.schema.ts';
import type { DemandChangeGranularity } from './demand-change-granularity.schema.ts';
import type { DemandChangeRegion } from './demand-change-region.schema.ts';

/**
 * Region, period and granularity of the change in demand to get.
 */
export type DemandChangeQuery = Readonly<{
  /**
   * Part of Spain whose demand changed.
   */
  region: DemandChangeRegion;

  /**
   * Range of days the changes cover.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: DemandChangeGranularity;
}>;
