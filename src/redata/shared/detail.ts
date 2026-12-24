import type { Granularity } from './granularity.schema.ts';
import type { Period } from './period.schema.ts';
import { countPoints } from './periods.ts';

const maxDetailedPointsToSaveTokens = 31;

/**
 * Tells whether each point of a period can have its own breakdown.
 *
 * @param period - Range of days asked for.
 * @param granularity - Size of the points.
 * @returns Whether the points are few enough.
 */
export const hasDetailedPoints = (period: Period, granularity: Granularity) =>
  countPoints(period, granularity) <= maxDetailedPointsToSaveTokens;
