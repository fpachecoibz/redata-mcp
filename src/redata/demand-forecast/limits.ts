import { adviseStart, maxDaysByHour } from '../shared/limits.ts';
import type { Period } from '../shared/period.schema.ts';
import { countPoints } from '../shared/periods.ts';

const firstDay = '2018-12-28';

/**
 * Checks that REData can answer about the demand forecast of a period.
 *
 * @param period - Range of days to check.
 * @throws {Error} If the period starts before the data or is too long.
 */
export const checkPeriod = (period: Period) => {
  if (period.start < firstDay) {
    const advice = adviseStart(period, firstDay, { max: maxDaysByHour, size: 'day' });

    throw new Error(`The demand forecast starts on ${firstDay}. ${advice}.`);
  }

  const days = countPoints(period, 'day');

  if (days > maxDaysByHour) {
    throw new Error(
      `The period has ${days} days, and the limit is ${maxDaysByHour}. Use a shorter period, or split it into several calls.`,
    );
  }
};
