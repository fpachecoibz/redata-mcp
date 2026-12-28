import { dayOf, findRuns, listHours } from './hours.ts';
import type { Period } from './period.schema.ts';
import { findMissing } from './periods.ts';

/**
 * Finds the parts of a period by hour that have no data.
 *
 * @param period - Range of days to cover.
 * @param hours - Start of each hour with data, in order, in ISO 8601 with the Madrid offset.
 * @returns The days with no data at all and, apart from them, the runs of hours with no data in the
 * days that have some.
 */
export const findGaps = (period: Period, hours: readonly string[]) => {
  const hoursWithData = new Set(hours);
  const daysWithData = new Set(hours.map(dayOf));

  return {
    missing: findMissing(
      period,
      'day',
      [...daysWithData].map((day) => ({ day })),
    ),
    missingHours: findRuns(
      listHours(period),
      (hour) => daysWithData.has(dayOf(hour)) && !hoursWithData.has(hour),
    ),
  };
};
