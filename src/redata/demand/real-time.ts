import { dayOf, hourOf } from '../shared/hours.ts';
import { sum } from '../shared/numbers.ts';
import type { Period } from '../shared/period.schema.ts';
import { noDataError } from '../shared/publication.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Indicator } from '../shared/request.ts';

const requestMeasurements = async (period: Period) => {
  const indicators = await requestIndicators('demanda/demanda-tiempo-real', {
    period,
    granularity: 'hour',
  });

  return indicators.find(({ id }) => id === '2037')?.points ?? [];
};

const measurementsPerHour = 12;

const minMeasurementsForAverage = 6;

const toPoint = (time: string, powers: readonly number[], currentHour: string) =>
  time === currentHour || powers.length < minMeasurementsForAverage
    ? { time, demand: Math.round(sum(powers) / measurementsPerHour), partial: true as const }
    : { time, demand: Math.round(sum(powers) / powers.length) };

const findCurrent = (measurements: Indicator['points'], today: string) => {
  const last = measurements.at(-1);

  return last?.day === today
    ? { time: last.time, power: last.value, unit: 'MW' as const }
    : undefined;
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
  const measurements = await requestMeasurements(period);

  if (measurements.length === 0) {
    throw noMeasurementsError(period, today);
  }

  const measurementsByHour = Map.groupBy(measurements, ({ time }) => hourOf(time));

  const points = [...measurementsByHour].map(([hour, found]) =>
    toPoint(
      hour,
      found.map(({ value }) => value),
      currentHour,
    ),
  );

  return { basis: 'real_time', current: findCurrent(measurements, today), points } as const;
};
