import type { Community } from '../shared/community.schema.ts';
import { dayOf, findRuns, getCurrentHour, listHours } from '../shared/hours.ts';
import { checkDaysByHour, checkStartToAvoidFalseOutage, firstDayByDay } from '../shared/limits.ts';
import { sum } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { findMissing } from '../shared/periods.ts';
import type { Region } from '../shared/region.schema.ts';
import { isCommunity } from '../shared/regions.ts';
import type { Demand } from './demand.schema.ts';
import { getMeteredDemand } from './metered-hours.ts';
import { getRealTimeDemand } from './real-time.ts';

const firstDays: Readonly<Record<Exclude<Region, Community | 'mainland'>, string>> = {
  spain: '2019-01-01',
  canary_islands: firstDayByDay,
  balearic_islands: firstDayByDay,
  ceuta: firstDayByDay,
  melilla: firstDayByDay,
};

const checkQuery = (region: Region, period: Period) => {
  if (isCommunity(region)) {
    throw new Error(
      `There is no hourly data for autonomous communities such as "${region}". Use granularity "month" or "year", or one of these regions: ${Object.keys(firstDays).join(', ')}.`,
    );
  }

  if (region === 'mainland') {
    throw new Error(
      'There is no reliable hourly data for "mainland". Use region "spain", of which the mainland is about 94%, or granularity "day".',
    );
  }

  checkStartToAvoidFalseOutage(period, 'hour', {
    name: `Demand for "${region}"`,
    firstDay: firstDays[region],
  });
  checkDaysByHour(period);
};

const findExtremes = (points: Demand['points']) => {
  const wholeHours = points.filter(({ partial }) => !partial);
  const [firstHour] = wholeHours;

  if (!firstHour) {
    return {};
  }

  return {
    max: wholeHours.reduce((max, hour) => (hour.demand > max.demand ? hour : max), firstHour),
    min: wholeHours.reduce((min, hour) => (hour.demand < min.demand ? hour : min), firstHour),
  };
};

const findGaps = (period: Period, points: Demand['points']) => {
  const hoursWithData = new Set(points.map(({ time }) => time));
  const daysWithData = new Set(points.map(({ time }) => dayOf(time)));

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

/**
 * Gets the electricity consumed in a region by hour.
 *
 * @param region - Part of Spain.
 * @param period - Range of days.
 * @returns The demand, in MWh, and that of Spain right now, in MW, when the period includes today.
 * @throws {Error} If the query is not supported, there is no data, or REData fails.
 */
export const getHourlyDemand = async (region: Region, period: Period): Promise<Demand> => {
  checkQuery(region, period);

  const currentHour = getCurrentHour();

  const { basis, current, points }: Pick<Demand, 'basis' | 'current' | 'points'> =
    region === 'spain'
      ? await getRealTimeDemand(period, currentHour)
      : await getMeteredDemand(region, period, dayOf(currentHour));

  return {
    region,
    period,
    granularity: 'hour',
    basis,
    unit: 'MWh',
    current,
    total: sum(points.map(({ demand }) => demand)),
    ...findExtremes(points),
    points,
    ...findGaps(period, points),
  };
};
