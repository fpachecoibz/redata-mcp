import { requestMeteredDemand } from '../shared/metered-demand.ts';
import type { Period } from '../shared/period.schema.ts';
import { addDays } from '../shared/periods.ts';
import { findPublication, noLateDataError } from '../shared/publication.ts';
import type { Region } from '../shared/region.schema.ts';

const requestHours = async (region: Region, period: Period, today: string) =>
  requestMeteredDemand({ region, period, granularity: 'hour' }, today);

const maxDaysToPublish = 20;

const requestPublication = async (region: Region, period: Period, today: string) => {
  const firstRecentDay = addDays(today, -maxDaysToPublish);

  if (period.end < firstRecentDay) {
    return undefined;
  }

  const recentHours = await requestHours(region, { start: firstRecentDay, end: today }, today);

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
  const hours = await requestHours(region, period, today);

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

  const points = hours.map(({ time, value, isWhole }) =>
    isWhole ? { time, demand: value } : { time, demand: value, partial: true as const },
  );

  return { basis: 'metered', points } as const;
};
