import { checkWholePeriod, firstDayByDay } from '../shared/limits.ts';
import type { Period } from '../shared/period.schema.ts';
import { countPoints } from '../shared/periods.ts';
import type { PeakMetric } from './peak-metric.schema.ts';

const checkHasStarted = ({ start, end }: Period, today: string) => {
  if (start > today) {
    throw new Error(
      `The period from ${start} to ${end} has not started yet: today is ${today}. There are no forecasts of peaks. Use an earlier "start".`,
    );
  }
};

const firstDayOfMetric: Readonly<Record<PeakMetric, string>> = {
  demand: firstDayByDay,
  renewable_generation: firstDayByDay,
  emission_free_generation: '2014-01-01',
};

const checkStart = (metric: PeakMetric, { start }: Period) => {
  const firstDay = firstDayOfMetric[metric];

  if (start < firstDay) {
    throw new Error(
      `The peaks of a period start on ${firstDay}. Use that date or a later one as "start", or leave "period" out for the all-time record.`,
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
 * @param metric - What the peaks are the highest values of.
 * @param period - Range of days to check.
 * @param today - Current day.
 * @throws {Error} If the period has not started, starts before the data, cuts a month or is too long.
 */
export const checkPeriod = (metric: PeakMetric, period: Period, today: string) => {
  checkHasStarted(period, today);
  checkStart(metric, period);
  checkWholePeriod(period, 'month', today);
  checkLength(period);
};
