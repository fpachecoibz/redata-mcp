import { firstDayByDay } from '../shared/limits.ts';
import type { Period } from '../shared/period.schema.ts';
import { countPoints, firstDayOf, lastDayOf } from '../shared/periods.ts';

const checkHasStarted = ({ start, end }: Period, today: string) => {
  if (start > today) {
    throw new Error(
      `The period from ${start} to ${end} has not started yet: today is ${today}. There are no forecasts of peaks. Use an earlier "start".`,
    );
  }
};

const checkStart = ({ start }: Period) => {
  if (start < firstDayByDay) {
    throw new Error(
      `The peaks of a period start on ${firstDayByDay}. Use that date or a later one as "start", or leave "period" out for the all-time record.`,
    );
  }
};

const checkWholeMonthsToAvoidLosingPeaks = (period: Period, today: string) => {
  const start = firstDayOf(period.start, 'month');
  const end = lastDayOf(period.end, 'month');
  const endLeavesDataOut = period.end !== end && period.end < today;

  if (period.start !== start || endLeavesDataOut) {
    throw new Error(
      `The period cuts a month. It must cover whole months, except the current one, which can end today: use ${start} to ${end}.`,
    );
  }
};

const maxMonths = 24;

const checkLength = (period: Period) => {
  const months = countPoints(period, 'month');

  if (months > maxMonths) {
    throw new Error(
      `The period has ${months} months, and the limit is ${maxMonths}. Use a shorter period, or split it into several calls and take the highest peak.`,
    );
  }
};

/**
 * Checks that REData can answer about the peaks of a period.
 *
 * @param period - Range of days to check.
 * @param today - Current day.
 * @throws {Error} If the period has not started, starts before the data, cuts a month or is too long.
 */
export const checkPeriod = (period: Period, today: string) => {
  checkHasStarted(period, today);
  checkStart(period);
  checkWholeMonthsToAvoidLosingPeaks(period, today);
  checkLength(period);
};
