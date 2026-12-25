import { dayOf } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays, splitByPoint } from '../shared/periods.ts';
import { findPublication, noLateDataError } from '../shared/publication.ts';
import type { Region } from '../shared/region.schema.ts';
import { requestIndicators } from '../shared/request.ts';

const requestPublishedHoursOfOneMonth = async (region: Region, period: Period, today: string) => {
  const indicators = await requestIndicators('demanda/evolucion', {
    region,
    period,
    granularity: 'hour',
  });

  const demand = indicators.find(({ id }) => id === '10297');
  const firstDayUpdatedBeforeItEnded = demand?.lastUpdate ? dayOf(demand.lastUpdate) : today;

  return demand?.points.filter(({ day }) => day < firstDayUpdatedBeforeItEnded) ?? [];
};

const splitByMonth = (period: Period) => splitByPoint(period, 'month');

const requestPublishedHours = async (region: Region, period: Period, today: string) => {
  const hoursByMonth = await Promise.all(
    splitByMonth(period).map(async (month) =>
      requestPublishedHoursOfOneMonth(region, month, today),
    ),
  );

  return hoursByMonth.flat();
};

const maxDaysToPublish = 20;

const requestPublication = async (region: Region, period: Period, today: string) => {
  const firstRecentDay = addDays(today, -maxDaysToPublish);

  if (period.end < firstRecentDay) {
    return undefined;
  }

  const recentHours = await requestPublishedHours(
    region,
    { start: firstRecentDay, end: today },
    today,
  );

  return findPublication(recentHours, firstRecentDay);
};

/**
 * Gets the metered demand by hour of a region other than Spain, which is published a few days late.
 *
 * @param region - Electricity system.
 * @param period - Range of days.
 * @param today - Current day.
 * @returns The demand of each hour of the days already published, in MWh.
 * @throws {Error} If no day is published, or REData fails.
 */
export const getMeteredDemand = async (region: Region, period: Period, today: string) => {
  const hours = await requestPublishedHours(region, period, today);

  if (hours.length === 0) {
    throw noLateDataError(
      {
        name: `demand data by hour for "${region}"`,
        delay:
          'By hour, the demand of today is only available for "spain". That of the other regions is published a few days late',
      },
      { period, granularity: 'hour' },
      await requestPublication(region, period, today),
    );
  }

  return {
    basis: 'metered',
    points: hours.map(({ time, value }) => ({ time, demand: value })),
  } as const;
};
