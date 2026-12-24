import type { Granularity } from './granularity.schema.ts';
import type { Period } from './period.schema.ts';
import type { Region } from './region.schema.ts';

/**
 * What the areas that answer about a region are asked for.
 */
export type Query = Readonly<{
  /**
   * Part of Spain the data is about.
   */
  region: Region;

  /**
   * Range of days the data covers.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: Granularity;
}>;
