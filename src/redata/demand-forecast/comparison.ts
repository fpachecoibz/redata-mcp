import { sum, toPercentage } from '../shared/numbers.ts';
import type { DemandForecast } from './demand-forecast.schema.ts';
import type { HourPoint } from './points.ts';

const takeComparable = ({ demand, forecast, difference }: HourPoint) =>
  demand === undefined || forecast === undefined || difference === undefined
    ? []
    : [{ demand, forecast, difference }];

/**
 * Compares the electricity consumed with the forecast, over the hours that have a difference.
 *
 * @param points - Hours of the period.
 * @returns The comparison, or nothing when no hour can be compared.
 */
export const compareHours = (points: readonly HourPoint[]): DemandForecast['comparison'] => {
  const hours = points.flatMap(takeComparable);

  if (hours.length === 0) {
    return undefined;
  }

  const demand = sum(hours.map((hour) => hour.demand));
  const forecast = sum(hours.map((hour) => hour.forecast));
  const difference = sum([demand, -forecast]);
  const deviations = hours.map((hour) => Math.abs(hour.difference));

  return {
    hours: hours.length,
    demand,
    forecast,
    difference,
    differencePercentage: toPercentage(difference, forecast),
    averageDeviation: Math.round(sum(deviations) / hours.length),
  };
};
