import type { Period } from '../shared/period.schema.ts';
import { countPoints } from '../shared/periods.ts';
import type { PriceGranularity } from './price-granularity.schema.ts';

const checkStartToAvoidFalseOutage = ({ start }: Period) => {
  if (start < '2014-01-01') {
    throw new Error(
      'Prices start on 2014-01-01, and the PVPC on 2021-06-01. Use one of those dates or a later one as "start".',
    );
  }
};

const maxDaysByHour = 7;

const checkDaysByHour = (period: Period) => {
  const days = countPoints(period, 'day');

  if (days > maxDaysByHour) {
    throw new Error(
      `The period has ${days} days, and the limit with granularity "hour" is ${maxDaysByHour}. Use a shorter period, granularity "day", or split it into several calls.`,
    );
  }
};

const findLastDayWithinOneMonth = (start: string) => {
  const date = new Date(start);
  const year = date.getUTCFullYear();
  const nextMonth = date.getUTCMonth() + 1;
  const dayBeforeTheSameOne = Date.UTC(year, nextMonth, date.getUTCDate() - 1);
  const endOfNextMonth = Date.UTC(year, nextMonth + 1, 0);

  return new Date(Math.min(dayBeforeTheSameOne, endOfNextMonth)).toISOString().slice(0, 10);
};

const checkOneMonthOfOneRequest = ({ start, end }: Period) => {
  const lastDay = findLastDayWithinOneMonth(start);

  if (end > lastDay) {
    throw new Error(
      `The period is longer than one month, the limit with granularity "day". From ${start} it can end on ${lastDay} at the latest. Use a shorter period, or split it into several calls.`,
    );
  }
};

/**
 * Checks that REData can answer about a period with one request, and that the answer is not too long.
 *
 * @param period - Range of days to check.
 * @param granularity - Size of each point.
 * @throws {Error} If the period starts before the data or is too long.
 */
export const checkPeriod = (period: Period, granularity: PriceGranularity) => {
  checkStartToAvoidFalseOutage(period);

  if (granularity === 'hour') {
    checkDaysByHour(period);
  } else {
    checkOneMonthOfOneRequest(period);
  }
};
