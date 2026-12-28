import { toHours } from '../shared/real-time-demand.ts';
import type { HourlyEnergy, RealTimeDemand } from '../shared/real-time-demand.ts';
import type { DemandForecast } from './demand-forecast.schema.ts';

/**
 * Figures of one hour.
 */
export type HourPoint = DemandForecast['points'][number];

/**
 * Electricity of one hour in each series, without those that have no data in it.
 */
type EnergyBySeries = Readonly<Partial<Record<keyof RealTimeDemand, HourlyEnergy>>>;

const toPoint = (time: string, energies: EnergyBySeries, currentHour: string): HourPoint => {
  const { forecast, scheduled, scheduledWithSelfConsumption, demand } = energies;
  const isInProgress = time === currentHour;
  const isPartial = isInProgress || Object.values(energies).some(({ isWhole }) => !isWhole);
  const isComparable = !isInProgress && forecast?.isWhole && demand?.isWhole;

  return {
    time,
    forecast: forecast?.energy,
    scheduled: scheduled?.energy,
    scheduledWithSelfConsumption: scheduledWithSelfConsumption?.energy,
    demand: demand?.energy,
    ...(isComparable && { difference: demand.energy - forecast.energy }),
    ...(isPartial && { partial: true }),
  };
};

const groupByTime = (series: RealTimeDemand) => {
  const energies = Object.entries(series).flatMap(([name, measurements]) =>
    toHours(measurements).map((hour) => ({ name, hour })),
  );

  return Map.groupBy(energies, ({ hour }) => hour.time);
};

/**
 * Joins the series of the demand by hour.
 *
 * @param series - Measurements of each series.
 * @param currentHour - Start of the hour in progress.
 * @returns The hours in which some series has data, in order.
 */
export const joinByHour = (series: RealTimeDemand, currentHour: string) =>
  [...groupByTime(series)]
    .toSorted(([a], [b]) => Date.parse(a) - Date.parse(b))
    .map(([time, energies]) =>
      toPoint(
        time,
        Object.fromEntries(energies.map(({ name, hour }) => [name, hour])),
        currentHour,
      ),
    );
