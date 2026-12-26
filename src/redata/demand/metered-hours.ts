import type { Period } from '../shared/period.schema.ts';
import { addDays } from '../shared/periods.ts';
import { findPublication, noLateDataError } from '../shared/publication.ts';
import type { Region } from '../shared/region.schema.ts';
import { requestDemand } from './demand-points.ts';

const maxDaysToPublish = 20;

const requestPublication = async (region: Region, period: Period, today: string) => {
  const firstRecentDay = addDays(today, -maxDaysToPublish);

  if (period.end < firstRecentDay) {
    return undefined;
  }

  const recentHours = await requestDemand(region, { start: firstRecentDay, end: today }, 'hour');

  return findPublication(recentHours, firstRecentDay);
};

/**
 * Gets the metered demand by hour of a region other than Spain, which is published a few days late.
 *
 * @param region - Electricity system.
 * @param period - Range of days.
 * @param today - Current day.
 * @returns The demand of each hour with data, in MWh. Those of the days that were not over at the
 * last update of REData are partial.
 * @throws {Error} If no hour has data, or REData fails.
 */
export const getMeteredDemand = async (region: Region, period: Period, today: string) => {
  const hours = await requestDemand(region, period, 'hour');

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

  const points = hours.map(({ time, value, isUnfinished }) =>
    isUnfinished ? { time, demand: value, partial: true as const } : { time, demand: value },
  );

  return { basis: 'metered', points } as const;
};
