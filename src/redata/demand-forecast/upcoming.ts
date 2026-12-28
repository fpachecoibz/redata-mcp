import { sum } from '../shared/numbers.ts';
import { toHours } from '../shared/real-time-demand.ts';
import type { Measurements } from '../shared/real-time-demand.ts';
import type { DemandForecast } from './demand-forecast.schema.ts';

/**
 * Sums up the forecast of the hours that have not started yet.
 *
 * @param forecast - Power expected to be consumed every five minutes.
 * @param currentHour - Start of the hour in progress.
 * @returns How far it reaches, its total and its highest hour, or nothing when no hour still to come
 * has a whole forecast.
 */
export const findUpcoming = (
  forecast: Measurements,
  currentHour: string,
): DemandForecast['upcoming'] => {
  const hours = toHours(forecast).filter(
    ({ time, isWhole }) => isWhole && Date.parse(time) > Date.parse(currentHour),
  );

  const [firstHour] = hours;
  const lastHour = hours.at(-1);

  if (!firstHour || !lastHour) {
    return undefined;
  }

  const highest = hours.reduce((max, hour) => (hour.energy > max.energy ? hour : max), firstHour);

  return {
    lastHour: lastHour.time,
    total: sum(hours.map(({ energy }) => energy)),
    max: { time: highest.time, forecast: highest.energy },
  };
};
