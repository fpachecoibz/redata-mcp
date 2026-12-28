import { asCall } from '../shared/call.ts';
import { dayOf, getCurrentHour } from '../shared/hours.ts';
import { findGaps } from '../shared/missing-hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { requestRealTimeDemand } from '../shared/real-time-demand.ts';
import { compareHours } from './comparison.ts';
import { compareNow } from './current.ts';
import type { DemandForecast } from './demand-forecast.schema.ts';
import { checkPeriod } from './limits.ts';
import { joinByHour } from './points.ts';
import { requestNoDataError } from './publication.ts';
import { findUpcoming } from './upcoming.ts';

/**
 * Period of the demand forecast to get.
 */
export type DemandForecastQuery = Readonly<{
  /**
   * Range of days the forecast covers.
   */
  period: Period;
}>;

/**
 * Gets the electricity expected to be consumed in Spain by hour, next to what was consumed.
 *
 * @param query - Period, which can go beyond what is published.
 * @returns The forecast, the schedules and the demand, in MWh.
 * @throws {Error} If the period is not supported, it has no data, or REData fails.
 */
export const getDemandForecast = asCall(
  async ({ period }: DemandForecastQuery): Promise<DemandForecast> => {
    checkPeriod(period);

    const currentHour = getCurrentHour();
    const today = dayOf(currentHour);
    const series = await requestRealTimeDemand(period);
    const points = joinByHour(series, currentHour);

    if (points.length === 0) {
      throw await requestNoDataError(period, today);
    }

    const hoursWithForecast = points.filter(({ forecast }) => forecast !== undefined);

    return {
      region: 'spain',
      period,
      unit: 'MWh',
      current: compareNow(series, today),
      comparison: compareHours(points),
      upcoming: findUpcoming(series.forecast, currentHour),
      points,
      ...findGaps(
        period,
        hoursWithForecast.map(({ time }) => time),
      ),
    };
  },
);
