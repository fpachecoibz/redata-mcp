import { checkMonthsOrYears } from '../shared/limits.ts';
import type { Period } from '../shared/period.schema.ts';
import { countPoints } from '../shared/periods.ts';

const maxMonths = 12;

const checkLength = (period: Period) => {
  const months = countPoints(period, 'month');

  if (months > maxMonths) {
    throw new Error(
      `The period has ${months} months, and the limit is ${maxMonths}. Use a shorter period, or split it into several calls.`,
    );
  }
};

/**
 * Checks that the regions can be compared over a period.
 *
 * @param period - Range of days to check.
 * @param today - Current day.
 * @throws {Error} If the period cuts a month, starts before the data or is too long.
 */
export const checkPeriod = (period: Period, today: string) => {
  checkMonthsOrYears(period, 'month', today, {
    name: 'The comparison of regions',
    firstDay: '2011-01-01',
    max: maxMonths,
  });
  checkLength(period);
};
