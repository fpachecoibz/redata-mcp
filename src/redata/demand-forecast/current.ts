import { sum } from '../shared/numbers.ts';
import { findCurrentDemand } from '../shared/real-time-demand.ts';
import type { RealTimeDemand } from '../shared/real-time-demand.ts';
import type { DemandForecast } from './demand-forecast.schema.ts';

/**
 * Compares the demand at this moment with the forecast for the same instant.
 *
 * @param series - Measurements of the demand and of its forecast.
 * @param today - Current day.
 * @returns The last measurement of today, on its own when that instant has no forecast, or nothing
 * when there is none.
 */
export const compareNow = (
  series: Pick<RealTimeDemand, 'demand' | 'forecast'>,
  today: string,
): DemandForecast['current'] => {
  const { demand, forecast } = series;
  const current = findCurrentDemand(demand, today);

  if (!current) {
    return undefined;
  }

  const { time, value: power } = current;
  const expected = forecast.find((measurement) => measurement.time === time);

  return {
    time,
    power,
    ...(expected && {
      forecastPower: expected.value,
      difference: sum([power, -expected.value]),
    }),
    unit: 'MW',
  };
};
