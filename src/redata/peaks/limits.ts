import {
  adviseStart,
  checkPeriod as checkPoints,
  checkWholePeriod,
  firstDayByDay,
  maxPoints,
} from '../shared/limits.ts';
import type { Period } from '../shared/period.schema.ts';
import { countPoints } from '../shared/periods.ts';
import { adviseEarlierPeriod, findLastFinishedDay } from '../shared/publication.ts';
import type { PeakMetric } from './peak-metric.schema.ts';
import type { PeaksGranularity } from './peaks-granularity.schema.ts';
import type { PeriodQuery } from './period-query.ts';

const checkHasStarted = ({ period, granularity = 'month' }: PeriodQuery, today: string) => {
  const { start, end } = period;

  if (start > today) {
    const advice = adviseEarlierPeriod(findLastFinishedDay(today), granularity);

    throw new Error(
      `The period from ${start} to ${end} has not started yet: today is ${today}. There are no forecasts of peaks. ${advice}`,
    );
  }
};

const firstDayOfMetric: Readonly<Record<PeakMetric, string>> = {
  demand: firstDayByDay,
  renewable_generation: firstDayByDay,
  emission_free_generation: '2014-01-01',
};

const maxMonths = 24;

const checkWholeMonths = (metric: PeakMetric, { start, end }: Period, today: string) => {
  const firstDay = firstDayOfMetric[metric];
  const periodWithData = { start: start < firstDay ? firstDay : start, end };

  checkWholePeriod(periodWithData, 'month', today, { firstDay, max: maxMonths });
};

const checkStart = (metric: PeakMetric, period: Period) => {
  const firstDay = firstDayOfMetric[metric];

  if (period.start < firstDay) {
    const advice = adviseStart(period, firstDay, { max: maxMonths, size: 'month' });

    throw new Error(
      `The peaks of a period start on ${firstDay}. ${advice}, or leave "period" out for the all-time record.`,
    );
  }
};

const checkLength = (period: Period) => {
  const months = countPoints(period, 'month');

  if (months > maxMonths) {
    throw new Error(
      `The period has ${months} months, and the limit is ${maxMonths}. Use a shorter period, granularity "year" for up to ${maxPoints.year} whole years, or split it into several calls and take the highest peak.`,
    );
  }
};

/**
 * Checks that the all-time records are not asked for by month or by year.
 *
 * @param granularity - Size of the points asked for, if any.
 * @throws {Error} If there is one, which needs a period.
 */
export const checkRecordsHaveNoPoints = (granularity: PeaksGranularity | undefined) => {
  if (granularity) {
    throw new Error(
      `Granularity "${granularity}" needs a "period", of ${maxPoints[granularity]} whole ${granularity}s at most. Add it, or leave "granularity" out for the all-time record.`,
    );
  }
};

/**
 * Checks that REData can answer about the peaks of a period.
 *
 * @param query - Metric, period and granularity to check.
 * @param today - Current day.
 * @throws {Error} If the period has not started, starts before the data, cuts a month or a point, or
 * is too long.
 */
export const checkPeriod = (query: PeriodQuery, today: string) => {
  const { metric, period, granularity } = query;

  checkHasStarted(query, today);

  if (granularity) {
    checkPoints(period, granularity, today, {
      name: 'The data on peaks',
      firstDay: firstDayOfMetric[metric],
    });
  } else {
    checkWholeMonths(metric, period, today);
    checkStart(metric, period);
    checkLength(period);
  }
};
