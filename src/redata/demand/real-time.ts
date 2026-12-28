import { dayOf } from '../shared/hours.ts';
import type { Period } from '../shared/period.schema.ts';
import { noDataError } from '../shared/publication.ts';
import { findCurrentDemand, requestRealTimeDemand, toHours } from '../shared/real-time-demand.ts';
import type { HourlyEnergy, Measurements } from '../shared/real-time-demand.ts';

const toPoint = ({ time, energy, isWhole }: HourlyEnergy, currentHour: string) => {
  const isPartial = time === currentHour || !isWhole;

  return { time, demand: energy, ...(isPartial && { partial: true as const }) };
};

const findCurrent = (demand: Measurements, today: string) => {
  const current = findCurrentDemand(demand, today);

  return current && { time: current.time, power: current.value, unit: 'MW' as const };
};

const noMeasurementsError = (period: Period, today: string) =>
  period.start === today
    ? new Error(
        `There is no demand data for "spain" on ${today} yet. By hour, it appears a few minutes after it happens. Try again in a few minutes, or use earlier dates.`,
      )
    : noDataError({ region: 'spain', period }, 'demand');

/**
 * Gets the demand of Spain by hour, from its real-time measurements.
 *
 * @param period - Range of days.
 * @param currentHour - Start of the hour in progress.
 * @returns The demand of each hour with data, in MWh, and the demand right now, in MW, when the
 * period includes today.
 * @throws {Error} If there are no measurements, or REData fails.
 */
export const getRealTimeDemand = async (period: Period, currentHour: string) => {
  const today = dayOf(currentHour);
  const { demand } = await requestRealTimeDemand(period);

  if (demand.length === 0) {
    throw noMeasurementsError(period, today);
  }

  return {
    basis: 'real_time',
    current: findCurrent(demand, today),
    points: toHours(demand).map((hour) => toPoint(hour, currentHour)),
  } as const;
};
