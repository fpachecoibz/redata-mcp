import type { PriceGranularity } from './price-granularity.schema.ts';

/**
 * Size of the points that average many days, whose prices take one request per month.
 */
export type MonthOrYear = Extract<PriceGranularity, 'month' | 'year'>;

/**
 * Tells whether the points are months or years.
 *
 * @param granularity - Size of each point.
 * @returns Whether it is one of them.
 */
export const isMonthOrYear = (granularity: PriceGranularity): granularity is MonthOrYear =>
  granularity === 'month' || granularity === 'year';
