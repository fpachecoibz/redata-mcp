import {
  adviseLength,
  adviseStart,
  checkDaysByHour,
  checkLength,
  findLimit,
  maxDaysByHour,
} from '../shared/limits.ts';
import type { Period } from '../shared/period.schema.ts';
import { countPoints, firstDayOf } from '../shared/periods.ts';
import { firstDayOfSpotByQuarter } from './hourly-prices.ts';
import { isMonthOrYear } from './month-or-year.ts';
import type { HourOrLonger, MonthOrYear } from './month-or-year.ts';
import type { PriceGranularity } from './price-granularity.schema.ts';

const firstDayOfPrices = '2014-01-01';

const findLastDayWithinOneMonth = (start: string) => {
  const date = new Date(start);
  const year = date.getUTCFullYear();
  const nextMonth = date.getUTCMonth() + 1;
  const dayBeforeTheSameOne = Date.UTC(year, nextMonth, date.getUTCDate() - 1);
  const endOfNextMonth = Date.UTC(year, nextMonth + 1, 0);

  return new Date(Math.min(dayBeforeTheSameOne, endOfNextMonth)).toISOString().slice(0, 10);
};

const fitsInOneMonth = ({ start, end }: Period) => end <= findLastDayWithinOneMonth(start);

const adviseLengthOfPrices = (period: Period, granularity: HourOrLonger) => {
  if (granularity === 'day') {
    return fitsInOneMonth(period) ? '' : ', and one month at most in each call';
  }

  return adviseLength(period, findLimit(granularity));
};

const anyDayAdvice =
  'Prices start on 2014-01-01, and the PVPC on 2021-06-01. Use one of those dates or a later one as "start"';

const startAdvice: Readonly<Record<HourOrLonger, string>> = {
  hour: anyDayAdvice,
  day: anyDayAdvice,
  month:
    'Prices start on 2014-01-01, and the PVPC on 2021-06-01. Use one of those dates, or the first day of a later month, as "start"',
  year: 'Prices start on 2014-01-01, and the PVPC has whole years since 2022-01-01. Use one of those dates, or the first day of a later year, as "start"',
};

const checkStartToAvoidFalseOutage = ({ start, end }: Period, granularity: HourOrLonger) => {
  if (start < firstDayOfPrices) {
    const lengthAdvice = adviseLengthOfPrices({ start: firstDayOfPrices, end }, granularity);

    throw new Error(`${startAdvice[granularity]}${lengthAdvice}.`);
  }
};

const maxDaysByQuarter = 2;

const offerHours = (period: Period) => {
  if (period.start < firstDayOfPrices) {
    return '';
  }

  return countPoints(period, 'day') > maxDaysByHour
    ? `, or granularity "hour" for up to ${maxDaysByHour} days`
    : `, or granularity "hour", which starts on ${firstDayOfPrices}`;
};

const checkStartByQuarter = (period: Period) => {
  if (period.start < firstDayOfSpotByQuarter) {
    const advice = adviseStart(period, firstDayOfSpotByQuarter, {
      max: maxDaysByQuarter,
      size: 'day',
    });

    throw new Error(
      `The spot price by quarter of an hour starts on ${firstDayOfSpotByQuarter}. ${advice}${offerHours(period)}.`,
    );
  }
};

const checkDaysByQuarter = (period: Period) => {
  const days = countPoints(period, 'day');

  if (days > maxDaysByQuarter) {
    throw new Error(
      `The period has ${days} days, and the limit with granularity "quarter_hour" is ${maxDaysByQuarter}. Use a shorter period, granularity "hour" for up to ${maxDaysByHour} days, or split it into several calls.`,
    );
  }
};

const checkOneMonthOfOneRequest = (period: Period) => {
  if (!fitsInOneMonth(period)) {
    const { start } = period;

    throw new Error(
      `The period is longer than one month, the limit with granularity "day". From ${start} it can end on ${findLastDayWithinOneMonth(start)} at the latest. Use a shorter period, or split it into several calls.`,
    );
  }
};

const checkStartsWithAPoint = (period: Period, granularity: MonthOrYear) => {
  const firstDay = firstDayOf(period.start, granularity);

  if (period.start !== firstDay) {
    const lengthAdvice = adviseLengthOfPrices(period, granularity);
    const alternative = fitsInOneMonth(period)
      ? ', or granularity "day" for up to one month of exact days'
      : '';

    throw new Error(
      `The period starts in the middle of a ${granularity}. With granularity "${granularity}" it must start on the first day of one: use ${firstDay} as "start"${lengthAdvice}${alternative}.`,
    );
  }
};

/**
 * Checks that there are prices for a period, and that it takes neither too many requests nor too
 * long an answer.
 *
 * @param period - Range of days to check.
 * @param granularity - Size of each point.
 * @throws {Error} If the period starts before the data or in the middle of a month or a year that is
 * a point, or is too long.
 */
export const checkPeriod = (period: Period, granularity: PriceGranularity) => {
  if (granularity === 'quarter_hour') {
    checkStartByQuarter(period);
    checkDaysByQuarter(period);

    return;
  }

  checkStartToAvoidFalseOutage(period, granularity);

  if (isMonthOrYear(granularity)) {
    checkStartsWithAPoint(period, granularity);
    checkLength(period, granularity);
  } else if (granularity === 'hour') {
    checkDaysByHour(period, fitsInOneMonth(period));
  } else {
    checkOneMonthOfOneRequest(period);
  }
};
