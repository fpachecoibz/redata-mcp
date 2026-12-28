import { hourOf } from './hours.ts';
import { sum } from './numbers.ts';
import type { Period } from './period.schema.ts';
import { requestIndicators } from './request.ts';
import type { Indicator } from './request.ts';

/**
 * Power of a series every five minutes, in MW and in order.
 */
export type Measurements = Indicator['points'];

/**
 * Demand of Spain in real time and what was planned for it, with the series that have no data empty.
 */
export type RealTimeDemand = Readonly<{
  /**
   * Power consumed.
   */
  demand: Measurements;

  /**
   * Power expected to be consumed.
   */
  forecast: Measurements;

  /**
   * Power that the plants are due to generate, without the self-consumption that is not scheduled.
   */
  scheduled: Measurements;

  /**
   * The scheduled power plus an estimate of that self-consumption.
   */
  scheduledWithSelfConsumption: Measurements;
}>;

/**
 * Requests the demand of Spain in real time to REData.
 *
 * @param period - Range of days, which can go beyond what is published.
 * @returns The measurements of each series.
 * @throws {Error} If REData fails.
 */
export const requestRealTimeDemand = async (period: Period): Promise<RealTimeDemand> => {
  const indicators = await requestIndicators('demanda/demanda-tiempo-real', {
    period,
    granularity: 'hour',
  });

  const take = (id: string) => indicators.find((indicator) => indicator.id === id)?.points ?? [];

  return {
    demand: take('2037'),
    forecast: take('2052'),
    scheduled: take('2053'),
    scheduledWithSelfConsumption: take('2054'),
  };
};

/**
 * Electricity of one hour.
 */
export type HourlyEnergy = Readonly<{
  /**
   * Start of the hour, in ISO 8601 with the Madrid offset.
   */
  time: string;

  /**
   * Electricity of the measurements there are, in MWh.
   */
  energy: number;

  /**
   * Whether the hour has all its measurements.
   */
  isWhole: boolean;
}>;

const measurementsPerHour = 12;

/**
 * Calculates the electricity of each hour from its measurements.
 *
 * @param measurements - Power every five minutes.
 * @returns The hours that have some measurement, in order.
 */
export const toHours = (measurements: Measurements): readonly HourlyEnergy[] =>
  [...Map.groupBy(measurements, ({ time }) => hourOf(time))].map(([time, found]) => ({
    time,
    energy: Math.round(sum(found.map(({ value }) => value)) / measurementsPerHour),
    isWhole: found.length >= measurementsPerHour,
  }));

/**
 * Finds the demand at this moment.
 *
 * @param demand - Power consumed every five minutes.
 * @param today - Current day.
 * @returns The last measurement, or nothing when it is not of today.
 */
export const findCurrentDemand = (demand: Measurements, today: string) => {
  const last = demand.at(-1);

  return last?.day === today ? last : undefined;
};
